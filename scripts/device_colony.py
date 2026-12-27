"""RimFront personal edition. Run on the player's own computer only.

Requires Python 3.9+ and PyJWT[crypto]. No public bind, proxy, hosted account
service or client secret. See https://developers.openai.com/siwc/token-sharing-open-source/sign-in
and https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference.
"""
import base64
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request

import jwt

ADDRESS = ('127.0.0.1', 18767)
HOST = '%s:%d' % ADDRESS
ORIGIN = 'http://' + HOST
CALLBACK = ORIGIN + '/auth/callback'
ISSUER = 'https://auth.openai.com'
API = 'https://api.openai.com/v1'
TOKEN = ISSUER + '/api/accounts/oauth/token'
AUTHORIZE = ISSUER + '/api/accounts/authorize'
DYNAMIC = 'dynamic_agent_client'
SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
JOBS = {'build', 'cook', 'harvest', 'mine', 'research', 'chop'}
MODEL = re.compile(r'gpt-(?:4o|4\.1|[56](?:\.\d{1,2})?)(?:-(?:nano|mini|astra|luna|sol))?(?:-\d{4}-\d{2}-\d{2})?')
ASSET = re.compile(
    r'index\.html|apple-touch-icon\.png|manifest\.json|frontier-bg\.jpg|'
    r'icons/campfire-(?:48|192|512|mask-512)\.png|assets/index-[\w-]+\.(?:css|js)|'
    r'audio/(?:(?:latch|hammer|wood|wrench|rex|bark|answer|stone|wrap|embers)\.wav|home\.mp3)')


def require(ok):
    if not ok:
        raise ValueError('Invalid request or response')


def stringify(value):
    return json.dumps(value, separators=(',', ':'), allow_nan=False)


def read_assets(root):
    """Build a fixed allowlist once. Never resolve a path from a browser request."""
    assets = {}
    require(not root.is_symlink())
    for sub in ('', 'assets', 'icons', 'audio'):
        directory = root / sub
        require(not directory.is_symlink())
        if not directory.is_dir():
            continue
        for file in directory.iterdir():
            name = file.relative_to(root).as_posix()
            if ASSET.fullmatch(name):
                require(not file.is_symlink() and file.is_file())
                assets['/' + name] = file.read_bytes()
    html = assets['/index.html'].decode()
    html = re.sub(r'<link\b[^>]*https://fonts\.(?:googleapis|gstatic)\.com[^>]*>', '', html)
    html = re.sub(r'<script\s*>.*?</script>', '', html, flags=re.S)
    html = html.replace('<head>', '<head><meta name="rimfront-device" content="local">', 1)
    scripts = re.findall(r'<script\b[^>]*\bsrc="([^"]+)"', html)
    require('rimfront-device' in html and 'serviceWorker' not in html)
    require(scripts and all(src in assets for src in scripts))
    assets['/'] = assets['/index.html'] = html.encode()
    return assets


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(url, *, form=None, body=None, bearer=None, stream=False):
    # Fixed TLS destinations. Never forward a request or a credential on redirect.
    require(url.startswith(ISSUER + '/') or url in (API+'/models', API+'/responses'))
    require(not bearer or url in (API+'/models', API+'/responses'))
    require(form is None or url.startswith(ISSUER + '/'))
    headers = {'Accept': 'text/event-stream' if stream else 'application/json'}
    data = None
    if bearer:
        headers['Authorization'] = 'Bearer ' + bearer
    if form is not None:
        data = urlencode(form).encode()
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
    elif body is not None:
        data = stringify(body).encode()
        headers['Content-Type'] = 'application/json'
    opener = build_opener(ProxyHandler({}), NoRedirect())
    return opener.open(Request(url, data=data, headers=headers), timeout=25 if stream else 10)


def fetch_json(url, **kwargs):
    with request(url, **kwargs) as r:
        data = r.read(1_048_577)
        require(len(data) <= 1_048_576)
        result = json.loads(data)
        require(isinstance(result, dict))
        return result


def verify(token, client, nonce):
    header = jwt.get_unverified_header(token)
    require(header.get('alg') == 'RS256' and isinstance(header.get('kid'), str) and header['kid'])
    keys = fetch_json(ISSUER + '/.well-known/jwks.json')['keys']
    key, = [k for k in keys if k.get('kid') == header['kid'] and k.get('kty') == 'RSA'
            and k.get('use', 'sig') == 'sig' and k.get('alg', 'RS256') == 'RS256']
    identity = jwt.decode(token, jwt.PyJWK.from_dict(key).key, algorithms=['RS256'],
                          audience=client, issuer=ISSUER,
                          options={'require': ['iss', 'aud', 'sub', 'exp', 'iat', 'nonce']})
    require(secrets.compare_digest(identity['nonce'], nonce))
    require(identity.get('azp', client) == client)
    require(isinstance(identity['sub'], str) and 0 < len(identity['sub']) < 512)
    return identity['sub']


def revoke(session):
    if not session or not session.get('refresh'):
        return True
    for delay in (0, .4):
        try:
            if delay:
                time.sleep(delay)
            config = fetch_json(ISSUER + '/.well-known/openid-configuration')
            endpoint = config['revocation_endpoint']
            require(config['issuer'] == ISSUER and endpoint.startswith(ISSUER + '/'))
            with request(endpoint, form={'client_id': session['client'], 'token': session['refresh'],
                                         'token_type_hint': 'refresh_token'}) as response:
                require(response.status == 200)
                return True
        except Exception:
            pass
    return False


class Registry:
    """Only opaque, non-credential identifiers can be written to this file."""
    def __init__(self, directory):
        self.file = directory / 'registrations.json'
        require(not directory.is_symlink() and not self.file.is_symlink())
        if self.file.exists():
            record = json.loads(self.file.read_text())
            self.host = record['host']
            require(uuid.UUID(self.host).urn == self.host)
            self.accounts = record['accounts']
            for a in self.accounts:
                require(set(a) == {'client', 'sub'} and a['client'] != DYNAMIC)
        else:
            self.host, self.accounts = uuid.uuid4().urn, []

    def save(self, accounts):
        folder = self.file.parent
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        require(not folder.is_symlink())
        if os.name == 'posix':
            os.chmod(folder, 0o700)
        with tempfile.NamedTemporaryFile(mode='w', dir=folder, delete=False) as f:
            temp = Path(f.name)
            json.dump({'host': self.host, 'accounts': accounts}, f)
        try:
            os.chmod(temp, 0o600)
            temp.replace(self.file)
            self.accounts = accounts
        finally:
            temp.unlink(missing_ok=True)

    def labels(self):
        return ['Account %d' % (i+1) for i in range(len(self.accounts))]


def integer(n, low=0, high=9999):
    return type(n) is int and low <= n <= high


def briefing(data):
    """Restrict the local bridge to the game's two anonymous scoring tasks."""
    require(set(data) == {'model', 'instructions', 'prompt'} and isinstance(data['instructions'], str))
    obj = json.loads(data['prompt'])
    require(isinstance(obj, dict))
    if 'options' in obj:
        planning = obj.pop('planning', False)
        require(type(planning) is bool)
        require(set(obj) == {'day', 'crew', 'meals', 'raw', 'wood', 'steel', 'options'})
        require(all(integer(v) for k, v in obj.items() if k != 'options') and obj['crew'])
        choices = obj['options']
        require(isinstance(choices, list) and 2 <= len(choices) <= 6)
        require(len(set(o['job'] for o in choices)) == len(choices))
        for o in choices:
            require(set(o) == {'job', 'skill', 'priority', 'count'} and o['job'] in JOBS and integer(o['count'], 1))
        instruction = 'Choose a routine job. Protect two meals per person. Two raw food make a meal.'
        if planning:
            instruction = 'Set a colony work priority for the next shifts. Count is demand, 1 is maintenance. Protect food and shelter.'
    else:
        require(set(obj) == {'job', 'candidates'} and obj['job'] in JOBS)
        choices = obj['candidates']
        require(isinstance(choices, list) and 2 <= len(choices) <= 6)
        for o in choices:
            require(set(o) == {'skill', 'priority', 'rest', 'food'} and integer(o['rest'], 0, 100)
                    and integer(o['food'], 0, 100))
        instruction = 'Select an eligible worker. Prefer higher skill, rest and food.'
    for o in choices:
        require(integer(o['priority'], 1, 4) and integer(o['skill'], 0, 20))
    # No arbitrary prompt, URL, chat history, tools or client-selected parameters.
    instruction += ' Priority 1 is highest. Reply only with JSON {"choice":0,"reason":"brief English reason"}. Use a zero-based index.'
    return obj, {'model': data['model'], 'instructions': instruction,
                 'input': [{'role': 'user', 'content': stringify(obj)}], 'store': False, 'stream': True}


def stream_answer(response, count, current):
    size, text, parts = 0, '', []
    deadline = time.monotonic() + 28
    while current() and time.monotonic() < deadline:
        line = response.readline(131073)
        size += len(line)
        require(line and len(line) <= 131072 and size <= 524288)
        if line.startswith(b'data:'):
            parts.append(line[5:].strip())
        if line.strip() or not parts:
            continue
        event = json.loads(b'\n'.join(parts))
        parts = []
        kind = event['type']
        require(kind not in ('response.failed', 'response.incomplete', 'error', 'response.refusal.delta'))
        if kind == 'response.output_text.delta':
            text += event['delta']
            require(len(text) <= 650)
        if kind == 'response.completed':
            require(current() and event.get('response', {}).get('status', 'completed') == 'completed')
            value = json.loads(text)
            require(set(value) == {'reason', 'choice'} and integer(value['choice'], 0, count-1))
            reason = value['reason']
            require(isinstance(reason, str) and 4 <= len(reason.strip()) <= 160
                    and not re.search(r'[<>\x00-\x1f]|https?:|sk-[\w-]+', reason, re.I))
            return stringify(value)
    raise ValueError('Incomplete stream')


class Device:
    def __init__(self, directory):
        self.registry = Registry(directory)
        self.lock = threading.Lock()
        self.pending = self.account = None
        self.failed = None
        self.busy = False

    def login(self, body, owner):
        require(isinstance(body, dict) and set(body) <= {'account'})
        with self.lock:
            # Each authorization has a fresh, tab-private capability. Do not
            # replace an existing grant with another identity on the same ID.
            require(not self.account or self.account['owner'] != owner)
            require(not self.pending or self.pending['owner'] != owner)
            reg = self.registry
            if not reg.file.exists():
                reg.save([])
            labels = reg.labels()
            label = body.get('account', labels[0] if labels else 'new')
            prior = reg.accounts[labels.index(label)] if label != 'new' else None
            ticket = {'owner': owner, 'prior': prior, 'nonce': secrets.token_urlsafe(32), 'state': secrets.token_urlsafe(32),
                      'verifier': secrets.token_urlsafe(64), 'until': time.monotonic()+216, 'used': False}
            self.pending, self.failed = ticket, None
            digest = hashlib.sha256(ticket['verifier'].encode()).digest()
            params = {'client_id': prior['client'] if prior else DYNAMIC, 'ext_agent_host_id': reg.host,
                      'response_type': 'code', 'redirect_uri': CALLBACK, 'scope': SCOPES,
                      'resource': API, 'state': ticket['state'], 'nonce': ticket['nonce'],
                      'code_challenge': base64.urlsafe_b64encode(digest).decode().rstrip('='),
                      'code_challenge_method': 'S256'}
            if not prior:
                params['agent_name_hint'] = 'RimFront'
            return {'url': AUTHORIZE + '?' + urlencode(params)}

    def callback(self, query):
        params = parse_qs(query, keep_blank_values=True, max_num_fields=12)
        require(all(len(values) == 1 for values in params.values()))
        args = {k: v[0] for k, v in params.items()}
        with self.lock:
            ticket = self.pending
            require(ticket and not ticket['used'] and ticket['until'] > time.monotonic())
            require(secrets.compare_digest(ticket['state'], args.get('state', '')))
            ticket['used'] = True
        session = None
        try:
            prior = ticket['prior']
            client = args.get('client_id', prior['client'] if prior else '')
            require('error' not in args and args['code'] and client != DYNAMIC
                    and re.fullmatch('[a-zA-Z0-9_-]{1,256}', client))
            require(not prior or prior['client'] == client)
            credentials = fetch_json(TOKEN, form={'client_id': client, 'code': args['code'],
                'grant_type': 'authorization_code', 'redirect_uri': CALLBACK, 'resource': API,
                'code_verifier': ticket['verifier']})
            sub = verify(credentials['id_token'], client, ticket['nonce'])
            session = {'owner': ticket['owner'], 'client': client, 'refresh': credentials.get('refresh_token'), 'used': 0}
            require(not prior or prior['sub'] == sub)
            require({'openid', 'resource.invoke', 'chatgpt.tokens.use.direct'} <= set(credentials['scope'].split()))
            require(credentials['token_type'].lower() == 'bearer' and integer(credentials['expires_in'], 1, 86400*365))
            access = credentials['access_token']
            require(isinstance(access, str) and access and not re.search(r'\s', access))
            session.update(access=access, until=time.monotonic()+credentials['expires_in'])
            catalog = fetch_json(API+'/models', bearer=access)['models']
            session['models'] = [{'slug': m['slug'], 'display_name': m['display_name']}
                                 for m in catalog if m.get('visibility') == 'list' and MODEL.fullmatch(m['slug'])
                                 and isinstance(m.get('display_name'), str) and 0 < len(m['display_name']) <= 100]
            require(session['models'] and access not in stringify(session['models']))
            with self.lock:
                require(self.pending is ticket and time.monotonic() < ticket['until'])
                record = {'client':client, 'sub':sub}
                accounts = self.registry.accounts
                if record not in accounts:
                    require(all(a['client'] != client for a in accounts))
                    self.registry.save(accounts + [record])
                session['label'] = self.registry.labels()[self.registry.accounts.index(record)]
                old, self.account, self.pending = self.account, session, None
            revoke(old)
            return True
        except Exception:
            with self.lock:
                if self.pending is ticket:
                    self.pending, self.failed = None, ticket['owner']
            revoke(session)
            return False

    def status(self, owner):
        with self.lock:
            if self.pending and self.pending['until'] <= time.monotonic():
                self.pending, self.failed = None, self.pending['owner']
            account = self.account
            connected = bool(account and secrets.compare_digest(account['owner'], owner)
                             and time.monotonic() < account['until'])
            return {'connected':connected, 'accounts':self.registry.labels(), 'failed':self.failed == owner,
                    'used':account['used'] if connected else 0,
                    'active':account['label'] if connected else None,
                    'models':account['models'] if connected else []}

    def respond(self, body, owner):
        obj, payload = briefing(body)
        with self.lock:
            account = self.account
            require(account and secrets.compare_digest(account['owner'], owner) and not self.busy and account['used'] < 6)
            require(time.monotonic() < account['until'])
            require(body['model'] in [m['slug'] for m in account['models']])
            if 'candidates' in obj:
                require(account.get('job') == obj['job'] and time.monotonic() < account['crew_until'])
            self.busy = True
            account['used'] += 1
            account.pop('job', None)
        try:
            choices = obj.get('options') or obj['candidates']
            current = lambda: self.account is account and time.monotonic() < account['until']
            with request(API+'/responses', body=payload, bearer=account['access'], stream=True) as response:
                text = stream_answer(response, len(choices), current)
            with self.lock:
                require(current() and account['access'] not in text)
                if 'options' in obj:
                    account['job'] = choices[json.loads(text)['choice']]['job']
                    account['crew_until'] = time.monotonic()+60
            return {'text':text}
        finally:
            with self.lock:
                self.busy = False

    def logout(self, owner=None):
        # Only the server shutdown path may clear another tab's grant.
        with self.lock:
            old = None
            if self.account and (owner is None or secrets.compare_digest(self.account['owner'], owner)):
                old, self.account = self.account, None
            if self.pending and (owner is None or secrets.compare_digest(self.pending['owner'], owner)):
                self.pending = None
            if owner is None or self.failed == owner:
                self.failed = None
        return revoke(old)


class LocalServer(ThreadingHTTPServer):
    def __init__(self, root, directory):
        self.assets, self.device = read_assets(root), Device(directory)
        super().__init__(ADDRESS, Handler)

    def handle_error(self, request, client_address):
        # No tracebacks, callback parameters or request details in the console.
        pass


class Handler(BaseHTTPRequestHandler):
    timeout = 15
    server_version = 'RimFront'
    sys_version = ''

    def log_message(self, *args):
        pass

    def send_error(self, code, *args):
        self.send(code)

    def send(self, code, data=b'', mime='application/json', location=None):
        self.close_connection = True
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy',
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://api.openai.com; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; worker-src 'none'")
        if location:
            self.send_header('Location', location)
        self.end_headers()
        self.wfile.write(data)

    def route(self):
        if self.headers.get_all('Host') != [HOST] or self.headers.get('Transfer-Encoding'):
            return self.send(403)
        target = urlsplit(self.path)
        if target.scheme or target.netloc or target.fragment:
            return self.send(400)
        path = target.path
        device = self.server.device
        get = self.command == 'GET'
        if get and path == '/auth/callback':
            try:
                ok = device.callback(target.query)
            except Exception:
                ok = False
            return self.send(303, location='/auth/complete' if ok else '/auth/failed')
        if get and path in ('/auth/complete','/auth/failed'):
            text = (b'ChatGPT connected. Close this tab and return to RimFront.' if path=='/auth/complete'
                    else b'Sign-in not completed. Return to RimFront and try again.')
            return self.send(200, text, 'text/plain; charset=utf-8')
        if get and path in self.server.assets:
            mime = mimetypes.guess_type(path)[0] or 'text/html'
            return self.send(200, self.server.assets[path], mime)
        if path not in ('/device/status','/device/login','/device/logout','/device/respond'):
            return self.send(404)
        origins = self.headers.get_all('Origin')
        owners = self.headers.get_all('X-RimFront-Session') or []
        if (target.query or self.headers.get_all('X-RimFront') != ['1'] or
                len(owners) != 1 or not re.fullmatch('[a-f0-9]{64}', owners[0]) or
                (origins != [ORIGIN] and (not get or origins)) or
                self.headers.get('Sec-Fetch-Site','same-origin') != 'same-origin'):
            return self.send(403)
        if get != (path == '/device/status'):
            return self.send(405)
        if get:
            result = device.status(owners[0])
        else:
            lengths = self.headers.get_all('Content-Length') or []
            if self.headers.get_content_type() != 'application/json' or len(lengths)!=1:
                return self.send(400)
            size = int(lengths[0])
            if not 0 < size <= 8192:
                return self.send(413)
            data = json.loads(self.rfile.read(size))
            if path == '/device/login':
                result = device.login(data, owners[0])
            elif path == '/device/logout':
                return self.send(200 if device.logout(owners[0]) else 502, b'{"closed":true}')
            else:
                result = device.respond(data, owners[0])
        return self.send(200, stringify(result).encode())

    def do_GET(self):
        try:
            self.route()
        except Exception:
            self.send(400, b'{}')

    do_POST = do_GET


def main():
    if len(sys.argv) != 1 or os.environ.get('VERCEL'):
        raise SystemExit('RimFront personal edition runs only on this device, without arguments.')
    here = Path(__file__).resolve().parent
    locations = [here/'game', here.parent/'game', here.parent/'dist', here/'dist']
    root = next((p for p in locations if (p/'index.html').is_file()), None)
    if not root:
        raise SystemExit('Keep the game folder with the personal edition.')
    try:
        server = LocalServer(root, Path.home()/'.config'/'rimfront-device')
    except Exception:
        raise SystemExit('Cannot start the private game. Check the folder, account directory or local port.')
    with server:
        print('RimFront personal edition — open '+ORIGIN+' in your browser. Stop with Ctrl+C.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            if not server.device.logout():
                print('Local session closed. Confirm disconnection in ChatGPT settings.')


if __name__ == '__main__':
    main()
