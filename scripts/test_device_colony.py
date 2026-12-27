"""Run with python scripts/test_device_colony.py. All provider traffic is mocked."""
import base64
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qsl, urlencode, urlsplit

from cryptography.hazmat.primitives.asymmetric import rsa
import jwt
import device_colony as app

TRANSPORT = app.request
CLIENT = 'oaiapp_control'
MODEL = 'gpt-6-luna'
REASON = 'Two raw food can make a meal.'
BRIEF = {'day':2,'crew':2,'meals':6,'raw':10,'wood':110,'steel':45,
         'options':[{'job':job,'skill':4,'priority':2,'count':1} for job in ('cook','harvest')]}
BODY = {'model':MODEL,'instructions':'client prose never sent','prompt':json.dumps(BRIEF)}
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
JWK = dict(json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())), kid='issuer-test')


def response(obj):
    out = io.BytesIO(json.dumps(obj).encode())
    out.status = 200
    return out


class LocalTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)/'game'
        (root/'assets').mkdir(parents=True)
        (root/'assets/index-v1.js').write_text('console.log(1)')
        (root/'index.html').write_text('<head><script src="/assets/index-v1.js"></script></head>'
                                       '<script>serviceWorker</script>')
        (root/'secret.txt').write_text('unserved')
        self.directory = Path(tmp.name)/'private'
        self.network = []
        self.tab = os.urandom(32).hex()
        self.problems = []
        self.auth = self.issued = None
        self.claim = {}
        self.scopes = app.SCOPES
        self.terminal = 'response.completed'
        self.fail_revoke = False
        self.revoked = 0
        self.opened = threading.Event()
        self.resume = threading.Event()
        self.resume.set()
        self.mock = patch.object(app, 'request', side_effect=self.provider)
        self.mock.start()
        self.addCleanup(self.mock.stop)
        self.server = app.LocalServer(root, self.directory)
        self.addCleanup(self.server.server_close)
        self.thread = threading.Thread(target=self.server.serve_forever, args=(.02,), daemon=True)
        self.thread.start()
        self.addCleanup(self.server.shutdown)

    def provider(self, url, **kw):
        self.network.append(url)
        try:
            if url == app.TOKEN:
                form = kw['form']
                self.assertEqual(form['client_id'], self.issued)
                self.assertEqual(form['resource'],app.API)
                self.assertEqual(form['grant_type'],'authorization_code')
                self.assertEqual(form['redirect_uri'],app.CALLBACK)
                self.assertNotIn('client_secret',form)
                digest=hashlib.sha256(form['code_verifier'].encode()).digest()
                self.assertEqual(base64.urlsafe_b64encode(digest).decode().rstrip('='),self.auth['code_challenge'])
                now=int(time.time())
                claims={'aud':self.issued,'iss':app.ISSUER,'sub':'mock-subject','nonce':self.auth['nonce'],
                        'iat':now,'exp':now+3600,**self.claim}
                token=jwt.encode(claims,KEY,algorithm='RS256',headers={'kid':'issuer-test'})
                return response({'access_token':'temporary-access','token_type':'Bearer','expires_in':3600,
                                 'refresh_token':'temporary-refresh','id_token':token,'scope':self.scopes})
            if url == app.ISSUER+'/.well-known/jwks.json':
                return response({'keys':[JWK]})
            if url == app.ISSUER+'/.well-known/openid-configuration':
                return response({'issuer':app.ISSUER,'revocation_endpoint':app.ISSUER+'/revocation'})
            if url == app.ISSUER+'/revocation':
                self.assertEqual(kw['form']['token_type_hint'],'refresh_token')
                self.assertEqual(kw['form']['token'],'temporary-refresh')
                if self.fail_revoke:
                    raise OSError('temporary-refresh')
                self.revoked+=1
                return response({})
            self.assertEqual(kw['bearer'],'temporary-access')
            if url == app.API+'/models':
                return response({'models':[
                    {'slug':'gpt-6.2-sol','visibility':'hidden','display_name':'Not selectable'},
                    {'slug':MODEL,'visibility':'list','display_name':'GPT-6 Luna'}]})
            self.assertEqual(url,app.API+'/responses')
            data = kw['body']
            self.assertTrue(kw['stream'] and data['stream'] and not data['store'])
            self.assertEqual(data['model'],MODEL)
            self.assertNotIn('client prose',data['instructions'])
            self.opened.set()
            self.resume.wait(timeout=3)
            text = json.dumps({'choice':0,'reason':REASON})
            events = [{'type':'response.output_text.delta','delta':p} for p in [text[:12], text[12:]]]
            if self.terminal:
                events.append({'type':self.terminal, 'response':{'status':'completed'}})
            return io.BytesIO(''.join('data: '+json.dumps(e)+'\n\n' for e in events).encode())
        except AssertionError:
            self.problems.append(url)
            raise

    def tearDown(self):
        self.assertFalse(self.problems)

    def http(self, path, body=None, headers=None, expected=200):
        conn = http.client.HTTPConnection(*app.ADDRESS,timeout=5)
        try:
            conn.request('GET' if body is None else 'POST', path,
                         body=None if body is None else json.dumps(body), headers=headers or {})
            res=conn.getresponse()
            data=res.read()
            self.assertEqual(res.status,expected,path.split('?')[0])
            self.assertEqual(res.getheader('Cache-Control'),'no-store')
            self.assertIsNone(res.getheader('Access-Control-Allow-Origin'))
            for secret in (b'temporary-access',b'temporary-refresh',b'mock-subject',b'fake-code'):
                self.assertNotIn(secret,data)
            if expected==303:
                return res.getheader('Location')
            return data
        finally:
            conn.close()

    def device(self, path, body=None, expected=200):
        headers = {'Content-Type':'application/json','X-RimFront':'1','Origin':app.ORIGIN,
                   'X-RimFront-Session':self.tab}
        data=self.http('/device/'+path,body,headers,expected)
        self.assertNotIn(self.tab.encode(),data)
        return json.loads(data or '{}')

    def login(self, **body):
        self.tab = os.urandom(32).hex()
        dest=urlsplit(self.device('login',body)['url'])
        self.assertEqual(dest.geturl().split('?')[0],app.AUTHORIZE)
        self.auth=dict(parse_qsl(dest.query))
        self.assertEqual(self.auth['redirect_uri'],app.CALLBACK)
        self.assertEqual(self.auth['code_challenge_method'],'S256')
        self.assertEqual(set(self.auth['scope'].split()),set(app.SCOPES.split()))
        self.assertNotIn('code_verifier',self.auth)
        return self.auth

    def finish(self, client=CLIENT, success=True, **extra):
        self.issued=client or self.auth['client_id']
        params={'state':self.auth['state'],'code':'fake-code',**extra}
        if client:
            params['client_id']=client
        loc=self.http('/auth/callback?'+urlencode(params),expected=303)
        self.assertEqual(loc,'/auth/complete' if success else '/auth/failed')

    def test_local_access_only(self):
        self.assertEqual(self.server.server_address,app.ADDRESS)
        self.assertIn(b'rimfront-device',self.http('/'))
        self.assertNotIn(b'serviceWorker',self.http('/index.html'))
        self.assertIn(b'console',self.http('/assets/index-v1.js'))
        for path in ['/secret.txt','/%2e%2e/private/registrations.json','/sw.js','/scripts/device_colony.py']:
            self.http(path,expected=404)
        self.http('/',headers={'Host':'control.invalid:18767'},expected=403)
        for headers in [{}, {'Origin':app.ORIGIN}, {'X-RimFront':'1'},
                        {'X-RimFront':'1','Origin':'https://control.invalid'},
                        {'X-RimFront':'1','Origin':app.ORIGIN,'Sec-Fetch-Site':'cross-site'}]:
            self.http('/device/login',{},headers,403)
        self.http('/device/status',expected=403)
        for bad in ('','xyz','a'*63,'b'*65):
            self.http('/device/status',headers={'X-RimFront':'1','X-RimFront-Session':bad},expected=403)
        self.http('/device/status',headers={'X-RimFront':'1'},expected=403)
        self.http('/device/status',headers={'X-RimFront':'1','X-RimFront-Session':self.tab})
        self.assertFalse(self.network)
        self.assertFalse(self.directory.exists())

    def test_https_and_destination_guards(self):
        with patch.object(app, 'build_opener', side_effect=AssertionError('Unexpected network')):
            for dest in ('http://api.openai.com/v1/models', 'http://auth.openai.com/path',
                         'https://auth.openai.com.invalid/path','https://api.openai.com/v1/files'):
                with self.assertRaises(ValueError):
                    TRANSPORT(dest)
            with self.assertRaises(ValueError):
                TRANSPORT(app.API+'/models', form={'client_id':CLIENT})
            with self.assertRaises(ValueError):
                TRANSPORT(app.ISSUER+'/endpoint', bearer='temporary-access')

    def test_callback_stream_logout_and_reauth(self):
        auth=self.login()
        self.assertEqual(auth['client_id'],app.DYNAMIC)
        self.assertEqual(auth['agent_name_hint'],'RimFront')
        self.finish()
        self.finish(success=False)
        self.assertEqual(self.network.count(app.TOKEN),1)
        result=self.device('status')
        self.assertTrue(result['connected'])
        self.assertEqual(result['models'],[{'slug':MODEL,'display_name':'GPT-6 Luna'}])
        self.assertEqual(result['active'],'Account 1')
        self.assertEqual(json.loads(self.device('respond', BODY)['text']),{'choice':0,'reason':REASON})
        crew={'job':'cook','candidates':[{'skill':v,'priority':2,'food':90,'rest':85} for v in [7,4]]}
        self.device('respond',{**BODY,'prompt':json.dumps(crew)})
        self.device('respond',{**BODY,'prompt':json.dumps(crew)},400)
        self.device('logout',{})
        self.assertEqual(self.revoked,1)
        self.assertFalse(self.device('status')['connected'])
        self.device('respond',BODY,400)
        file=self.directory/'registrations.json'
        self.assertEqual(json.loads(file.read_text()),{'host':auth['ext_agent_host_id'],
            'accounts':[{'client':CLIENT,'sub':'mock-subject'}]})
        if os.name=='posix':
            self.assertEqual(file.stat().st_mode&0o777,0o600)
        self.server.device=app.Device(self.directory)
        returning=self.login()
        self.assertEqual(returning['client_id'],CLIENT)
        self.assertNotIn('agent_name_hint',returning)
        self.assertEqual(returning['ext_agent_host_id'],auth['ext_agent_host_id'])
        for k in ('state','nonce','code_challenge'):
            self.assertNotEqual(auth[k],returning[k])
        self.finish(client=None)
        self.device('logout',{})
        self.login()
        self.finish(client='oaiapp_changed',success=False)
        self.login()
        self.claim={'sub':'other'}
        self.finish(success=False)
        self.login(account='new')
        self.finish(client='oaiapp_second')
        self.assertEqual(self.device('status')['accounts'],['Account 1','Account 2'])
        self.assertEqual(self.login(account='Account 1')['client_id'],CLIENT)

    def test_cancel_and_reject_invalid_identity(self):
        self.login()
        self.finish(state='other',success=False)
        self.finish(error='access_denied',success=False)
        self.login()
        self.finish(client=None,success=False)
        self.login()
        self.device('logout',{})
        self.finish(success=False)
        self.assertFalse(self.network)
        for claim in [{'iss':'not-openai'},{'aud':'other'},{'nonce':'invalid'},{'exp':1}]:
            self.claim=claim
            self.login()
            self.finish(success=False)
            self.assertFalse(self.device('status')['connected'])
        self.claim={}
        self.scopes='openid profile'
        self.login()
        self.finish(success=False)
        self.assertTrue(self.device('status')['failed'])
        self.assertNotIn(app.API+'/models',self.network)

    def test_two_tabs_and_stale_account(self):
        self.login()
        first = self.tab
        self.finish()
        self.device('login',{'account':'new'},400)
        self.device('respond',BODY)
        self.assertEqual(self.device('status')['used'],1)
        self.tab = os.urandom(32).hex()
        private = self.device('status')
        self.assertEqual((private['active'], private['models'], private['used']),(None, [], 0))
        self.device('respond',BODY,400)
        self.device('logout',{})
        self.assertEqual(self.revoked,0)
        self.login(account='new')
        second = self.tab
        self.tab = first
        self.assertTrue(self.device('status')['connected'])
        self.claim={'sub':'other'}
        self.finish(client='oaiapp_second')
        self.assertEqual(self.revoked,1)
        self.assertFalse(self.device('status')['connected'])
        self.device('respond',BODY,400)
        self.device('logout',{})
        self.tab = second
        self.assertEqual(self.device('status')['active'],'Account 2')
        self.assertEqual(self.device('status')['used'],0)
        self.assertEqual(self.network.count(app.API+'/responses'),1)
        self.assertEqual(self.revoked,1)
        self.device('respond',BODY)
        self.assertNotIn(self.tab,(self.directory/'registrations.json').read_text())
        self.device('logout',{})
        self.assertEqual(self.revoked,2)

    def test_foreign_tab_cannot_cancel_login(self):
        self.login()
        owner=self.tab
        self.tab=os.urandom(32).hex()
        self.device('logout',{})
        self.finish()
        self.assertFalse(self.device('status')['connected'])
        self.tab=owner
        self.assertTrue(self.device('status')['connected'])

    def test_restrict_jobs_and_reject_partial_stream(self):
        self.login()
        self.finish()
        for body in [{**BODY,'model':'gpt-6.2-sol'},{**BODY,'prompt':'invent work'},
                     {**BODY,'prompt':json.dumps({**BRIEF,'name':'private'})}]:
            self.device('respond',body,400)
        self.assertNotIn(app.API+'/responses',self.network)
        for self.terminal in ['response.failed','response.incomplete','error',None]:
            self.device('respond',BODY,400)
        self.terminal='response.completed'
        self.device('respond',BODY)
        self.device('respond',BODY)
        self.device('respond',BODY,400)
        self.assertEqual(self.network.count(app.API+'/responses'),6)

    def test_cancel_during_inference(self):
        self.login()
        self.finish()
        self.resume.clear()
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(1) as pool:
            pending=pool.submit(self.device,'respond',BODY,400)
            self.assertTrue(self.opened.wait(timeout=2))
            self.device('logout',{})
            self.resume.set()
            self.assertEqual(pending.result(),{})

    def test_failed_revocation_still_stops_locally(self):
        self.login()
        self.finish()
        self.fail_revoke=True
        self.assertEqual(self.device('logout',{},502),{'closed':True})
        self.assertFalse(self.device('status')['connected'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
