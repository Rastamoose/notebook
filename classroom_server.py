import argparse
import base64
import binascii
import json
import math
import re
import secrets
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from time import monotonic, time
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parent
ASSETS = {
    '/': ('landing.html', 'text/html; charset=utf-8'),
    '/landing.css': ('landing.css', 'text/css; charset=utf-8'),
    '/demo-question.png': ('agents/demo-question.png', 'image/png'),
    '/notebook': ('index.html', 'text/html; charset=utf-8'),
    '/index.html': ('index.html', 'text/html; charset=utf-8'),
    '/notebook.js': ('notebook.js', 'text/javascript; charset=utf-8'),
    '/classroom.js': ('classroom.js', 'text/javascript; charset=utf-8'),
}
PREVIEW_PREFIX = 'data:image/jpeg;base64,'
PRESENCE_SECONDS = 20
VIEW_SECONDS = 6
RECENT_EDIT_SECONDS = 7


class ClassroomServer(ThreadingHTTPServer):
    def __init__(self, address, records=None):
        self.rooms = {}
        self.records = records or ROOT / '.class-records'
        self.ended = {}
        self.room_lock = Lock()
        super().__init__(address, ClassroomHandler)


class ClassroomHandler(BaseHTTPRequestHandler):
    def respond(self, status, data, content_type):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, **data):
        self.respond(status, json.dumps(data).encode(), 'application/json')

    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path
        if path == '/' and 'profile' in parse_qs(url.query):
            path = '/notebook'
        asset = ASSETS.get(path)
        if not asset:
            self.send_error(404)
            return
        filename, content_type = asset
        self.respond(200, (ROOT / filename).read_bytes(), content_type)

    def do_POST(self):
        path = urlsplit(self.path).path
        page_paths = ('/api/classes/preview', '/api/classes/students', '/api/classes/snippets',
                      '/api/classes/end', '/api/classes/leave')
        if path not in ('/api/classes', '/api/classes/join', *page_paths):
            self.send_json(404, error='Unknown classroom action.')
            return
        if self.headers.get_content_type() != 'application/json':
            self.send_json(415, error='Send a JSON request.')
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            limit = {'/api/classes/end': 12_000_000, '/api/classes/snippets': 1_000_000,
                     '/api/classes/preview': 120_000}.get(path, 256)
            if not 0 < length <= limit:
                raise ValueError
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError
        except (ValueError, UnicodeError, RecursionError):
            self.send_json(400, error='Invalid classroom request.')
            return
        if path == '/api/classes/end':
            self.end_class(data)
            return
        if path in page_paths:
            self.page_request(path, data)
            return

        starting = path == '/api/classes'
        role = 'teacher' if starting else 'student'
        code = data.get('code')
        name = data.get('name', '')
        if not starting:
            code = code.strip().upper() if isinstance(code, str) else ''
            if not re.fullmatch(r'[A-F0-9]{6}', code):
                self.send_json(400, error='Enter a six-character class code.')
                return
            if not isinstance(name, str) or len(name) > 40:
                self.send_json(400, error='Enter a name up to 40 characters.')
                return

        with self.server.room_lock:
            if starting:
                code = secrets.token_hex(3).upper()
                while code in self.server.rooms:
                    code = secrets.token_hex(3).upper()
                self.server.rooms[code] = {'id': secrets.token_hex(16), 'started': time(), 'members': {}, 'snippets': [], 'view': None,
                                           'viewVersion': 0, 'teacherSeen': None, 'nextNumber': 0}
            room = self.server.rooms.get(code)
            if room is not None:
                member = secrets.token_urlsafe(24)
                members = room['members']
                members[member] = {
                    'role': role, 'number': room['nextNumber'], 'preview': None, 'seen': monotonic(),
                    'name': name.strip() if not starting else '', 'editVersion': 0, 'lastEdit': None,
                }
                room['nextNumber'] += 1

        if room is None:
            self.send_json(404, error='Class not found. Check the code with your teacher.')
        else:
            self.send_json(201 if starting else 200, code=code, role=role, member=member)

    def end_class(self, data):
        code, token, page = data.get('code'), data.get('member'), data.get('page')
        if not isinstance(code, str) or not isinstance(token, str):
            self.send_json(400, error='Invalid classroom membership.')
            return
        if (not isinstance(page, dict) or page.get('version') != 2
                or not isinstance(page.get('strokes'), list) or not isinstance(page.get('images'), list)):
            self.send_json(400, error='Invalid notebook snapshot.')
            return
        status, result = 403, {'error': 'This classroom action is unavailable to you.'}
        with self.server.room_lock:
            room = self.server.rooms.get(code)
            member = room and room['members'].get(token)
            if (code, token) in self.server.ended:
                status, result = 200, {'id': self.server.ended[code, token]}
            elif member and member['role'] == 'teacher':
                record = {'id': room['id'], 'code': code, 'started': room['started'], 'ended': time(),
                          'page': page, 'snippets': room['snippets']}
                try:
                    self.server.records.mkdir(mode=0o700, parents=True, exist_ok=True)
                    with tempfile.NamedTemporaryFile(mode='w', dir=self.server.records, delete=False) as stream:
                        pending = Path(stream.name)
                        try:
                            json.dump(record, stream, allow_nan=False)
                            stream.close()
                            pending.replace(self.server.records / (room['id'] + '.json'))
                        finally:
                            pending.unlink(missing_ok=True)
                except (OSError, ValueError, RecursionError):
                    status, result = 500, {'error': 'Could not save the class record. Try again.'}
                else:
                    self.server.ended[code, token] = room['id']
                    del self.server.rooms[code]
                    status, result = 200, {'id': room['id']}
        self.send_json(status, **result)

    def page_request(self, path, data):
        code, token = data.get('code'), data.get('member')
        if not isinstance(code, str) or not isinstance(token, str):
            self.send_json(400, error='Invalid classroom membership.')
            return
        uploading = path == '/api/classes/preview'
        sending = path == '/api/classes/snippets'
        leaving = path == '/api/classes/leave'
        role = 'student' if uploading or leaving else 'teacher'
        status, result = 403, {'error': 'This classroom action is unavailable to you.'}
        with self.server.room_lock:
            room = self.server.rooms.get(code)
            member = room and room['members'].get(token)
            if member and member['role'] == role:
                now = monotonic()
                if leaving:
                    del room['members'][token]
                    if room['view'] == member['number']:
                        room['view'] = 'overview'
                    status, result = 200, {}
                elif uploading:
                    preview = data.get('preview')
                    after = data.get('after', 0)
                    edit_version = data.get('editVersion', 0)
                    activity_age = data.get('activityAge', 0)
                    if (type(after) is not int or after < 0 or type(edit_version) is not int or edit_version < 0
                            or type(activity_age) is not int or activity_age < 0):
                        status, result = 400, {'error': 'Invalid snippet position.'}
                    elif 'preview' not in data or valid_preview(preview):
                        if 'preview' in data:
                            member['preview'] = preview
                        member['seen'] = now
                        if edit_version > member['editVersion']:
                            member['editVersion'], member['lastEdit'] = edit_version, now - min(activity_age, 7000) / 1000
                        viewing = 'joined'
                        if room['view'] is not None and now - room['teacherSeen'] < VIEW_SECONDS:
                            viewing = 'direct' if room['view'] == member['number'] else 'overview'
                        status, result = 200, {'snippets': room['snippets'][after:after + 5], 'viewing': viewing}
                    else:
                        status, result = 400, {'error': 'Invalid notebook preview.'}
                elif sending:
                    image = data.get('image')
                    width, height = data.get('width'), data.get('height')
                    size_valid = all(type(value) in (int, float) and 0 < value <= 20_000
                                     and math.isfinite(value) for value in (width, height))
                    if size_valid and valid_preview(image):
                        number = len(room['snippets']) + 1
                        room['snippets'].append({'number': number, 'image': image, 'width': width, 'height': height})
                        status, result = 201, {'number': number}
                    else:
                        status, result = 400, {'error': 'Invalid snippet image.'}
                else:
                    students = [entry for entry in room['members'].values()
                                if entry['role'] == 'student' and now - entry['seen'] <= PRESENCE_SECONDS]
                    view, version = data.get('view'), data.get('viewVersion', 0)
                    after = data.get('after', 0)
                    if (view is not None and view != 'overview' and (type(view) is not int or view < 1)
                            or type(version) is not int or version < 0 or type(after) is not int or after < 0):
                        status, result = 400, {'error': 'Invalid teacher view.'}
                    else:
                        if version >= room['viewVersion']:
                            if type(view) is int and not any(entry['number'] == view for entry in students):
                                view = 'overview'
                            room['view'], room['viewVersion'], room['teacherSeen'] = view, version, now
                        status, result = 200, {'students': [
                            {'number': entry['number'], 'name': entry['name'], 'preview': entry['preview'],
                             'recentEdit': entry['lastEdit'] is not None and now - entry['lastEdit'] < RECENT_EDIT_SECONDS}
                            for entry in students
                        ], 'snippets': room['snippets'][after:after + 5]}
        self.send_json(status, **result)


def valid_preview(preview):
    if not isinstance(preview, str) or not preview.startswith(PREVIEW_PREFIX):
        return False
    try:
        image = base64.b64decode(preview[len(PREVIEW_PREFIX):], validate=True)
    except (ValueError, binascii.Error):
        return False
    return image.startswith(b'\xff\xd8\xff') and image.endswith(b'\xff\xd9')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Run the Binder server.')
    parser.add_argument('--bind', default='127.0.0.1')
    parser.add_argument('--port', default=8000, type=int)
    parser.add_argument('--records', type=Path, help='Directory for ended class records')
    args = parser.parse_args()
    with ClassroomServer((args.bind, args.port), args.records) as server:
        print(f'Binder serving on http://{args.bind}:{server.server_port}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
