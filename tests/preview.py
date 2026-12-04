import os,sys,runpy
os.environ['CINEMA_PREVIEW']='1'
if '--port' in sys.argv:os.environ['PORT']=sys.argv[sys.argv.index('--port')+1]
runpy.run_path(os.path.join(os.path.dirname(__file__),'qa.py'),run_name='__main__')
