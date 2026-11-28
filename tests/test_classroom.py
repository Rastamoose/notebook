import json
import sys
import unittest
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from classroom_server import ClassroomServer


class ClassroomTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory())
        self.records = Path(directory)
        self.server = ClassroomServer(('127.0.0.1', 0), self.records)
        thread = Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, body=None):
        connection = HTTPConnection(*self.server.server_address, timeout=2)
        try:
            connection.request(method, path, json.dumps(body) if body is not None else None,
                               {'Content-Type': 'application/json'})
            response = connection.getresponse()
            return response.status, json.loads(response.read())
        finally:
            connection.close()

    def test_teacher_starts_and_separate_client_joins(self):
        status, teacher = self.request('POST', '/api/classes', {})
        self.assertEqual(status, 201)
        self.assertEqual(teacher['role'], 'teacher')
        self.assertRegex(teacher['code'], r'^[A-F0-9]{6}$')
        status, student = self.request('POST', '/api/classes/join', {'code': teacher['code'].lower()})
        self.assertEqual(status, 200)
        self.assertEqual(student['role'], 'student')
        self.assertEqual(student['code'], teacher['code'])
        self.assertNotEqual(teacher['member'], student['member'])

    def test_only_teacher_can_end_and_archive_an_immutable_session(self):
        _, teacher = self.request('POST', '/api/classes', {})
        _, student = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        snippet = {'image': 'data:image/jpeg;base64,/9j/4P/Z', 'width': 320, 'height': 80}
        for width in (320, 180):
            self.assertEqual(self.request('POST', '/api/classes/snippets', {**teacher, **snippet, 'width': width})[0], 201)
        page = {'version': 2, 'strokes': [{'points': [{'x': 1, 'y': 2}]}], 'images': []}
        self.assertEqual(self.request('POST', '/api/classes/end', {**student, 'page': page})[0], 403)
        self.assertEqual(list(self.records.iterdir()), [])
        status, record = self.request('POST', '/api/classes/end', {**teacher, 'page': page})
        self.assertEqual(status, 200)
        path = self.records / (record['id'] + '.json')
        final = json.loads(path.read_text())
        self.assertEqual(final['page'], page)
        self.assertEqual([item['width'] for item in final['snippets']], [320, 180])
        self.assertEqual(self.request('POST', '/api/classes/preview', student)[0], 403)
        page['strokes'].clear()
        self.assertEqual(self.request('POST', '/api/classes/end', {**teacher, 'page': page}), (200, record))
        self.assertEqual(json.loads(path.read_text()), final)

    def test_leaving_removes_only_the_student_and_allows_rejoining(self):
        _, teacher = self.request('POST', '/api/classes', {})
        _, first = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        _, second = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        self.assertEqual(self.request('POST', '/api/classes/leave', teacher)[0], 403)
        self.assertEqual(self.request('POST', '/api/classes/leave', first)[0], 200)
        self.assertEqual(self.request('POST', '/api/classes/preview', first)[0], 403)
        _, roster = self.request('POST', '/api/classes/students', teacher)
        self.assertEqual([student['number'] for student in roster['students']], [2])
        self.assertEqual(self.request('POST', '/api/classes/preview', second)[0], 200)
        self.assertEqual(self.request('POST', '/api/classes/join', {'code': teacher['code']})[0], 200)
        _, roster = self.request('POST', '/api/classes/students', teacher)
        self.assertEqual([student['number'] for student in roster['students']], [2, 3])

    def test_invalid_and_unknown_codes(self):
        for code, expected in [('???', 400), (23, 400), ('ABCDEF', 404)]:
            with self.subTest(code=code):
                status, result = self.request('POST', '/api/classes/join', {'code': code})
                self.assertEqual(status, expected)
                self.assertIn('error', result)

    def test_only_the_teacher_can_read_student_previews(self):
        _, teacher = self.request('POST', '/api/classes', {})
        _, student = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        _, second = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        _, outsider = self.request('POST', '/api/classes', {})
        image = 'data:image/jpeg;base64,/9j/4P/Z'
        upload = {**student, 'preview': image}
        self.assertEqual(self.request('POST', '/api/classes/preview', upload)[0], 200)
        self.assertEqual(self.request('POST', '/api/classes/preview', {**teacher, 'preview': image})[0], 403)
        self.assertEqual(self.request('POST', '/api/classes/preview', {**upload, 'preview': 'bad'})[0], 400)
        self.assertEqual(self.request('POST', '/api/classes/students', student)[0], 403)
        self.assertEqual(self.request('POST', '/api/classes/students', {**outsider, 'code': teacher['code']})[0], 403)
        self.assertEqual(self.request('POST', '/api/classes/preview', {**second, 'preview': image})[0], 200)
        status, roster = self.request('POST', '/api/classes/students', teacher)
        self.assertEqual(status, 200)
        self.assertEqual(roster['students'], [
            {'number': 1, 'name': '', 'preview': image, 'recentEdit': False},
            {'number': 2, 'name': '', 'preview': image, 'recentEdit': False},
        ])

    def test_student_expires_and_can_resume(self):
        with patch('classroom_server.monotonic', return_value=100) as clock:
            _, teacher = self.request('POST', '/api/classes', {})
            _, student = self.request('POST', '/api/classes/join', {'code': teacher['code']})
            clock.return_value = 125
            self.assertEqual(self.request('POST', '/api/classes/students', teacher)[1]['students'], [])
            self.assertEqual(self.request('POST', '/api/classes/preview', student)[0], 200)
            self.assertEqual(self.request('POST', '/api/classes/students', teacher)[1]['students'],
                             [{'number': 1, 'name': '', 'preview': None, 'recentEdit': False}])

    def test_teacher_snippets_reach_two_students_in_order(self):
        _, teacher = self.request('POST', '/api/classes', {})
        _, first = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        _, second = self.request('POST', '/api/classes/join', {'code': teacher['code']})
        image = 'data:image/jpeg;base64,/9j/4P/Z'
        payload = {'image': image, 'width': 320, 'height': 80}
        self.assertEqual(self.request('POST', '/api/classes/snippets', {**first, **payload})[0], 403)
        for number in range(1, 4):
            status, result = self.request('POST', '/api/classes/snippets', {**teacher, **payload})
            self.assertEqual((status, result['number']), (201, number))
        for student in (first, second):
            status, result = self.request('POST', '/api/classes/preview', {**student, 'after': 0})
            self.assertEqual(status, 200)
            self.assertEqual(result['snippets'], [
                {'number': number, **payload} for number in range(1, 4)
            ])
            status, result = self.request('POST', '/api/classes/preview', {**student, 'after': 2})
            self.assertEqual((status, result['snippets']), (200, [{'number': 3, **payload}]))
        status, result = self.request('POST', '/api/classes/students', {**teacher, 'after': 1})
        self.assertEqual((status, result['snippets']), (200, [
            {'number': 2, **payload}, {'number': 3, **payload},
        ]))

    def test_sidebar_view_and_recent_edit_follow_the_active_teacher(self):
        with patch('classroom_server.monotonic', return_value=100) as clock:
            _, teacher = self.request('POST', '/api/classes', {})
            _, first = self.request('POST', '/api/classes/join', {'code': teacher['code'], 'name': 'Amira'})
            _, second = self.request('POST', '/api/classes/join', {'code': teacher['code']})
            def view_payload(student):
                return self.request('POST', '/api/classes/preview', student)[1]['viewing']

            self.assertEqual(view_payload(first), 'joined')
            self.request('POST', '/api/classes/students', {**teacher, 'view': 'overview', 'viewVersion': 1})
            self.assertEqual((view_payload(first), view_payload(second)), ('overview', 'overview'))
            self.request('POST', '/api/classes/students', {**teacher, 'view': 2, 'viewVersion': 2})
            self.assertEqual((view_payload(first), view_payload(second)), ('overview', 'direct'))
            self.request('POST', '/api/classes/preview', {**first, 'editVersion': 1})
            roster = self.request('POST', '/api/classes/students', teacher)[1]['students']
            self.assertEqual(roster[0]['name'], 'Amira')
            self.assertEqual([item['recentEdit'] for item in roster], [True, False])
            clock.return_value = 107
            self.assertFalse(self.request('POST', '/api/classes/students', teacher)[1]['students'][0]['recentEdit'])
            clock.return_value = 116
            self.assertEqual((view_payload(first), view_payload(second)), ('joined', 'joined'))
            clock.return_value = 131
            self.request('POST', '/api/classes/preview', {**first, 'editVersion': 1})
            roster = self.request('POST', '/api/classes/students', teacher)[1]['students']
            self.assertFalse(roster[0]['recentEdit'])
            self.request('POST', '/api/classes/students', {**teacher, 'view': None, 'viewVersion': 3})
            self.request('POST', '/api/classes/students', {**teacher, 'view': 1, 'viewVersion': 2})
            self.assertEqual(view_payload(first), 'joined')


if __name__ == '__main__':
    unittest.main()
