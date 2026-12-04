"""Disposable real PostgreSQL + HTTP integration checks. Requires psycopg and local tool paths via QA_TOOLS."""
from pathlib import Path
import os,sys,subprocess,time,socket,secrets,json,urllib.request,urllib.error,http.cookiejar,uuid,concurrent.futures,datetime,traceback
ROOT=Path(__file__).resolve().parents[1];TOOLS=Path(os.environ.get('QA_TOOLS',str(ROOT.parent/'toolchains')))
sys.path.insert(0,str(TOOLS/'testdeps'))
import psycopg
from psycopg.rows import dict_row
folder=TOOLS/('cinema-qa-'+secrets.token_hex(4));folder.mkdir();data=folder/'pgdata';results=[]
subprocess.run([str(TOOLS/'postgres/bin/initdb'),'-D',str(data),'--username=postgres','--auth=trust','--encoding=UTF8','--locale=C.UTF-8'],stdout=subprocess.DEVNULL,check=True)
pglog=(folder/'postgres.log').open('w');applog=(folder/'app.log').open('w');pg=subprocess.Popen([str(TOOLS/'postgres/bin/postgres'),'-D',str(data),'-h','127.0.0.1','-p','55432','-k',''],stdout=pglog,stderr=pglog);app=None
BASE='http://127.0.0.1:18080';pw='CinemaPreview2026!' if os.environ.get('CINEMA_PREVIEW')=='1' else secrets.token_urlsafe(18)
def wait(port):
 for _ in range(180):
  try:
   with socket.create_connection(('127.0.0.1',port),timeout=.2):return
  except OSError:time.sleep(.2)
 raise RuntimeError('Startup did not complete')
class Client:
 def __init__(self):self.opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()));self.csrf=''
 def call(self,path,d=None,expected=200,csrf=True):
  headers={'Content-Type':'application/json'}
  if csrf:headers['X-CSRF-Token']=self.csrf
  req=urllib.request.Request(BASE+'/api'+path,data=json.dumps(d).encode() if d is not None else None,headers=headers)
  try:
   with self.opener.open(req,timeout=35) as r:status=r.status;body=json.load(r)
  except urllib.error.HTTPError as e:status=e.code;body=json.load(e)
  assert status==expected,(path,status,expected,body)
  return body
 def login(self,email):self.csrf=self.call('/login',{'email':email,'password':pw})['csrf'];return self
 def state(self):return self.call('/state')
def key():return uuid.uuid4().hex
def check(name,requirement,f):
 f();results.append({'test':name,'requirement':requirement,'status':'PASS','actual':'All assertions passed'});print('PASS',name,flush=True)
def register(role='CUSTOMER'):
 email='qa-'+key()+'@example.test';c=Client();c.call('/register',{'email':email,'password':pw,'display_name':'Synthetic Test User','role':role},201);return c,email
def order(c,sid,seats):
 q=c.call('/quote',{'screening_id':sid,'seats':seats});j={'screening_id':sid,'seats':seats,'signature':q['signature'],'operation_key':key()};return c.call('/bookings',j)['booking'],j
try:
 wait(55432)
 with psycopg.connect(host='127.0.0.1',port=55432,user='postgres',dbname='postgres',autocommit=True) as c:c.execute('CREATE DATABASE cinema');c.execute('CREATE ROLE cinema_app LOGIN');c.execute('CREATE ROLE anon');c.execute('CREATE ROLE authenticated')
 owner=psycopg.connect(host='127.0.0.1',port=55432,user='postgres',dbname='cinema',autocommit=True)
 owner.execute((ROOT/'database/schema.sql').read_text());owner.execute((ROOT/'database/permissions.sql').read_text())
 env=os.environ.copy();env.update(DB_URL='jdbc:postgresql://127.0.0.1:55432/cinema',DB_USER='cinema_app',DB_PASSWORD='unused-local-trust',DEMO_PASSWORD=pw,PORT='18080',BIND_ADDRESS='127.0.0.1',STATIC_DIR=str(ROOT/'frontend/dist'),COOKIE_SECURE='false',ENABLE_DEMO_TOOLS='true')
 cp=str(ROOT/'backend/target/classes')+':'+':'.join(str(TOOLS/(x+'.jar')) for x in ['gson','postgresql','jbcrypt'])
 command=['java','-jar',str(ROOT/'release/obrero-cinema.jar')] if os.environ.get('USE_JAR')=='1' else ['java','-cp',cp,'com.obrero.App']
 if os.environ.get('CINEMA_PREVIEW')=='1':env.update(PORT=os.environ.get('PORT','3000'),BIND_ADDRESS='0.0.0.0')
 app=subprocess.Popen(command,cwd=ROOT,env=env,stdout=applog,stderr=applog);wait(int(env['PORT']))
 if os.environ.get('CINEMA_PREVIEW')=='1':
  print('Local: http://localhost:'+env['PORT'],flush=True)
  while app.poll() is None:time.sleep(1)
  raise RuntimeError('Preview server stopped')
 admin=Client().login('admin@example.test');staff=Client().login('staff@example.test');customer=Client().login('customer@example.test');state=customer.state();sid=state['screenings'][0]['screening_id'];sid2=state['screenings'][1]['screening_id'];sid3=state['screenings'][2]['screening_id']
 def auth():
  Client().call('/state',expected=401);Client().call('/login',{'email':'customer@example.test','password':'wrong-password'},401);customer.call('/profile',{'display_name':'CSRF test'},403,False);customer.call('/movies',{},403);staff.call('/reports',expected=403);admin.call('/quote',{},403);customer.call('/users',{},403);staff.call('/register',{'email':'elevate@example.test','display_name':'No','password':pw,'role':'ADMINISTRATOR'},400)
 check('TC-01 Authentication, CSRF and backend role restrictions','SEC-01',auth)
 def reg():
  c,email=register();c.login(email);assert c.state()['user']['role']=='CUSTOMER'
  email='staff-'+key()+'@example.test';payload={'email':email,'display_name':'Admin-created Staff','password':pw,'role':'CINEMA_STAFF'};Client().call('/register',payload,400);customer.call('/staff',payload,403);staff.call('/staff',payload,403);admin.call('/staff',payload);created=Client().login(email);assert created.state()['user']['role']=='CINEMA_STAFF';admin.call('/staff',payload,409);assert owner.execute("SELECT count(*) FROM cinema.audit_logs WHERE action='CREATE_STAFF'").fetchone()[0]==1
 check('TC-02 Customer registration and Administrator-only staff creation','FR-01,FR-02',reg)
 def crud():
  j={'title':'CRUD '+key(),'genre':'Drama','runtime_minutes':90,'synopsis':'Synthetic movie','poster':'letter','active':True};mid=staff.call('/movies',j)['movie_id'];j.update(movie_id=mid,title=j['title']+' edited',active=False);staff.call('/movies',j);assert not next(x for x in staff.state()['movies'] if x['movie_id']==mid)['active'];assert all(x['movie_id']!=mid for x in customer.state()['movies']);staff.call('/movies',{**j,'movie_id':mid,'runtime_minutes':0},400)
 check('TC-03 Movie CRUD and deactivation','FR-03',crud)
 def schedules():
  x=state['screenings'][0];staff.call('/screenings',{'movie_id':x['movie_id'],'starts_at':x['starts_at'],'ticket_price':200,'active':True},409);assert (datetime.datetime.fromisoformat(x['ends_at'].replace('Z','+00:00'))-datetime.datetime.fromisoformat(x['starts_at'].replace('Z','+00:00'))).total_seconds()==90*60
 check('TC-04 Overlapping screening rejected and duration preserved','FR-04',schedules)
 saved={}
 def checkout():
  booking,j=order(customer,sid,[15,16]);saved.update(booking=booking,request=j);assert booking['total']==400;again=customer.call('/bookings',j);assert again['booking']['booking_id']==booking['booking_id'];customer.call('/bookings',{**j,'seats':[17]},409)
  assert owner.execute('SELECT count(*) FROM cinema.tickets WHERE booking_id=%s',(booking['booking_id'],)).fetchone()[0]==2
  assert owner.execute('SELECT amount FROM cinema.payments WHERE booking_id=%s',(booking['booking_id'],)).fetchone()[0]==400
 check('TC-05 Atomic successful checkout and idempotent retry','FR-05,TRX-01,TRX-02',checkout)
 def scoping():
  c,email=register();c.login(email);assert not c.state()['bookings'];c.call('/verify',{'reference':saved['booking']['reference']},403);assert not customer.state().get('users');assert not staff.state().get('bookings')
 check('TC-06 Customer ownership and role-scoped data','SEC-01',scoping)
 def immutability():
  x=state['screenings'][0];staff.call('/screenings',{'screening_id':sid,'movie_id':x['movie_id'],'starts_at':x['starts_at'],'ticket_price':250,'active':True},409)
  with psycopg.connect(host='127.0.0.1',port=55432,user='cinema_app',dbname='cinema') as c:
   for sql in ['UPDATE cinema.bookings SET total=total','UPDATE cinema.audit_logs SET action=action','DELETE FROM cinema.tickets']:
    try:c.execute(sql);c.commit();raise AssertionError('History permissions too broad')
    except psycopg.errors.InsufficientPrivilege:c.rollback()
 check('TC-07 Booked screening protected and least-privilege history','FR-04,SEC-02',immutability)
 def admission():
  b=staff.call('/verify',{'reference':saved['booking']['reference']})['booking'];assert not b.get('admitted_at');staff.call('/admit',{'booking_id':b['booking_id']});staff.call('/admit',{'booking_id':b['booking_id']},409);assert staff.call('/verify',{'reference':b['reference']})['booking']['admitted_at'];customer.call('/admit',{'booking_id':b['booking_id']},403)
 check('TC-08 Single admission and admission permission','FR-06,SEC-01',admission)
 def rollback():
  q=customer.call('/quote',{'screening_id':sid,'seats':[17]});before=owner.execute('SELECT (SELECT count(*) FROM cinema.bookings),(SELECT count(*) FROM cinema.tickets),(SELECT count(*) FROM cinema.payments),(SELECT count(*) FROM cinema.audit_logs)').fetchone()
  owner.execute("CREATE FUNCTION cinema.qa_fail_payment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Controlled payment-stage test failure' USING ERRCODE='23514'; END $$;CREATE TRIGGER qa_fail BEFORE INSERT ON cinema.payments FOR EACH ROW EXECUTE FUNCTION cinema.qa_fail_payment();")
  try:customer.call('/bookings',{'screening_id':sid,'seats':[17],'signature':q['signature'],'operation_key':key()},409)
  finally:owner.execute('DROP TRIGGER qa_fail ON cinema.payments;DROP FUNCTION cinema.qa_fail_payment();')
  after=owner.execute('SELECT (SELECT count(*) FROM cinema.bookings),(SELECT count(*) FROM cinema.tickets),(SELECT count(*) FROM cinema.payments),(SELECT count(*) FROM cinema.audit_logs)').fetchone();assert before==after
  r=admin.call('/demo/rollback',{});assert r['verified'] and r['before']==r['after']
  (ROOT/'docs/ROLLBACK_EVIDENCE.json').write_text(json.dumps({'failure_stage':'payment insert, after booking and seat writes','before':before,'after':after,'no_partial_records':before==after,'application_demo':r},indent=2))
 check('TC-09 Late failure rolls back booking, seats and payment','TRX-01',rollback)
 def concurrent_checkout():
  clients=[]
  for _ in range(2):c,email=register();c.login(email);clients.append(c)
  requests=[{'screening_id':sid,'seats':[17],'signature':c.call('/quote',{'screening_id':sid,'seats':[17]})['signature'],'operation_key':key()} for c in clients]
  def attempt(i):
   try:clients[i].call('/bookings',requests[i]);return 'COMMITTED'
   except AssertionError as e:
    if "409" in str(e):return 'REJECTED'
    raise
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:out=list(pool.map(attempt,range(2)))
  assert sorted(out)==['COMMITTED','REJECTED'];assert owner.execute('SELECT count(*) FROM cinema.tickets WHERE screening_id=%s AND seat_id=17',(sid,)).fetchone()[0]==1
  (ROOT/'docs/CONCURRENCY_EVIDENCE.json').write_text(json.dumps({'two_independent_customer_sessions':True,'same_seat':17,'results':out,'final_seat_allocations':1},indent=2))
 check('TC-10 Concurrent same-seat checkout','TRX-02',concurrent_checkout)
 def reporting():
  order(customer,sid2,list(range(1,23)));r=admin.call('/reports');source=owner.execute('SELECT coalesce(sum(quantity),0),coalesce(sum(total),0) FROM cinema.bookings').fetchone();assert sum(x['tickets'] for x in r['summary'])==source[0];assert sum(x['sales'] for x in r['summary'])==source[1];assert any(x['screening_id']==sid2 and x['remaining']==2 for x in r['exceptions']);assert all(x['remaining']<=2 for x in r['exceptions']);assert not admin.call('/reports?from=2000-01-01&to=2000-01-02')['detailed'];admin.call('/reports?from=2030-01-01&to=2020-01-01',expected=400)
 check('TC-11 Detailed, summary, date filters and capacity exceptions','RPT-01',reporting)
 def mart():
  r=admin.call('/etl',{});r2=admin.call('/etl',{});assert r['tickets']==r2['tickets'];assert r['sales']==r2['sales'];assert owner.execute('SELECT count(*) FROM reporting.fact_ticket_sales').fetchone()[0]==r['tickets'];assert owner.execute('SELECT count(*) FROM reporting.etl_runs WHERE NOT reconciled').fetchone()[0]==0
 check('TC-12 Repeatable data mart and source reconciliation','ADV-01',mart)
 def monthly():
  now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)));url=f'/sales-summary?year={now.year}&month={now.month}'
  staff.call(url,expected=403);customer.call(url,expected=403);r=admin.call(url);source=owner.execute("SELECT coalesce(sum(total),0),coalesce(sum(quantity),0),count(*) FROM cinema.bookings WHERE extract(year from created_at AT TIME ZONE 'Asia/Manila')=%s AND extract(month from created_at AT TIME ZONE 'Asia/Manila')=%s",(now.year,now.month)).fetchone();assert sum(x['revenue'] for x in r['daily'])==source[0];assert sum(x['tickets'] for x in r['daily'])==source[1];assert sum(x['bookings'] for x in r['daily'])==source[2]
  assert admin.call('/sales-summary?year=2000&month=1')['daily']==[];admin.call('/sales-summary?year=2026&month=13',expected=400);admin.call('/sales-summary?year=abc&month=1',expected=400)
 check('TC-16 Monthly revenue, empty months and restricted access','RPT-02,SEC-01',monthly)

 def logout():
  c,email=register();c.login(email);c.call('/logout',{});c.call('/state',expected=401)
 check('TC-13 Logout revokes session','SEC-01',logout)
 def revocation():
  c,email=register();c.login(email);uid=c.state()['user']['id'];admin.call('/users',{'user_id':uid,'action':'status','status':'INACTIVE'});c.call('/state',expected=401)
 check('TC-14 Deactivation invalidates sessions','SEC-01',revocation)
 def invariants():
  assert owner.execute('SELECT count(*) FROM cinema.bookings b WHERE b.quantity<>(SELECT count(*) FROM cinema.tickets t WHERE t.booking_id=b.booking_id) OR b.total IS DISTINCT FROM (SELECT amount FROM cinema.payments p WHERE p.booking_id=b.booking_id)').fetchone()[0]==0
  assert owner.execute('SELECT count(*) FROM (SELECT screening_id,seat_id FROM cinema.tickets GROUP BY 1,2 HAVING count(*)>1) x').fetchone()[0]==0
  assert owner.execute('SELECT count(*) FROM cinema.audit_logs WHERE action=\'CONFIRM_BOOKING\'').fetchone()[0]==owner.execute('SELECT count(*) FROM cinema.bookings').fetchone()[0]
 check('TC-15 Database invariants and booking audit records','TRX-01,SEC-02',invariants)
 with owner.cursor(row_factory=dict_row) as cur:
  columns=cur.execute("SELECT table_schema,table_name,column_name,data_type,is_nullable,column_default,is_identity FROM information_schema.columns WHERE table_schema IN ('cinema','reporting') ORDER BY table_schema,table_name,ordinal_position").fetchall()
  constraints=cur.execute("SELECT n.nspname schema_name,t.relname table_name,c.conname,pg_get_constraintdef(c.oid) definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname IN ('cinema','reporting') ORDER BY 1,2,3").fetchall()
 (ROOT/'docs/PHYSICAL_SCHEMA.json').write_text(json.dumps({'postgresql':'17.12','columns':columns,'constraints':constraints},default=str,indent=2))
 (ROOT/'docs/API_TEST_RESULTS.json').write_text(json.dumps({'version':'1.0.0','dbms':'PostgreSQL 17.12','checks':results},indent=2))
 print('ALL',len(results),'GROUPED CHECKS PASSED',flush=True)
except Exception:
 traceback.print_exc();applog.flush();print('APP LOG:',(folder/'app.log').read_text()[-6000:],flush=True);sys.exit(1)
finally:
 if app:app.terminate();app.wait(timeout=15)
 pg.terminate()
 try:pg.wait(timeout=15)
 except subprocess.TimeoutExpired:pg.kill()
