"""Lays out the outpost and writes its level file. Then run `npm run nav`, because the walkable ground depends on it.
python tools/levels/outpost.py missions/outpost/level.json"""
import json, sys
S=[]
def box(x,y,z,w,h,d,m,r=0,rx=0,rz=0,note=None):
    o={'s':'box','p':[round(x,3),round(y,3),round(z,3)],'d':[round(w,3),round(h,3),round(d,3)],'m':m}
    if r:o['r']=r
    if rx:o['rx']=rx
    if rz:o['rz']=rz
    if note:o['note']=note
    S.append(o)
def cyl(x,y,z,d,h,m,note=None):
    o={'s':'cyl','p':[x,y,z],'d':[d,h],'m':m}
    if note:o['note']=note
    S.append(o)
T=.2
def wall(axis,at,a,b,h,m,holes=(),y=0):
    """A wall along x (at z) or along z (at x), with holes (from, to, sill, head)."""
    def seg(u,v,y0,y1):
        if v-u<.02 or y1-y0<.02: return
        c=(u+v)/2
        if axis=='x': box(c,y+y0,at,v-u,y1-y0,T,m)
        else: box(at,y+y0,c,T,y1-y0,v-u,m)
    p=a
    for u,v,s,t in sorted(holes):
        seg(p,u,0,h); seg(u,v,0,s); seg(u,v,t,h); p=v
    seg(p,b,0,h)
def house(x0,z0,x1,z1,h,m,north=(),south=(),west=(),east=(),tilt=4,floor='wood'):
    wall('x',z0+T/2,x0,x1,h,m,north); wall('x',z1-T/2,x0,x1,h,m,south); wall('z',x0+T/2,z0+T,z1-T,h,m,west); wall('z',x1-T/2,z0+T,z1-T,h,m,east)
    cx,cz=(x0+x1)/2,(z0+z1)/2
    box(cx,.0,cz,x1-x0-.02,.05,z1-z0-.02,floor,note='floor'); box(cx,h-.02,cz,x1-x0-.05,.12,z1-z0-.05,m,note='ceiling'); box(cx,h+.12,cz,x1-x0+.9,.14,z1-z0+1.0,'metal',rx=tilt,note='roof')
    return {'min':[x0,-1,z0],'max':[x1,h+.1,z1],'sky':.14}
DOOR=lambda c:(c-.55,c+.55,0,2.15); WIN=lambda c,w=1.1:(c-w/2,c+w/2,1.05,1.95)
covers=[]
# Barracks, north-west: door to the yard, one back door to the north
covers.append(house(-20,-17,-9,-9.5,2.75,'wood',north=[DOOR(-18)],south=[DOOR(-11),WIN(-16.5)],east=[WIN(-13.2)]))
for i,x in enumerate((-15.4,-13.2,-11)): box(x,.05,-15.7,.95,.45,2.0,'wood',note='bunk'); box(x,.5,-15.7,.85,.14,1.9,'canvas'); box(x,1.35,-15.7,.95,.08,2.0,'wood'); box(x,1.43,-15.7,.85,.12,1.9,'canvas'); [box(x+a,.05,-15.7+b,.07,1.6,.07,'wood') for a in (-.45,.45) for b in (-.96,.96)]
box(-18.6,.05,-10.6,1.6,.72,.8,'wood',note='table'); box(-19.4,.05,-13.4,.7,1.9,1.4,'metal',note='lockers')
# Watch room, north-east: door to the west, alarm beside it
covers.append(house(11,-15,18,-9,2.75,'concrete',south=[WIN(15,1.6)],west=[DOOR(-10.4)],east=[WIN(-12)],floor='concrete'))
box(16.4,.05,-13.9,2.2,.74,.8,'wood',note='desk'); box(11.75,.05,-14.3,.9,1.8,.6,'metal',note='cabinet')
# Truck shed, west: roof on posts, open to the yard
for x in (-27.6,-20.4):
    for z in (3,8,13): box(x,0,z,.2,3.1,.2,'wood')
box(-24,3.05,8,8.4,.14,11.2,'metal',rz=-4,note='shed roof'); wall('z',-27.7,2.8,13.2,2.2,'metal'); covers.append({'min':[-28.3,-1,2.3],'max':[-19.7,3.6,13.7],'sky':.5})
def truck(x,z):
    box(x,.55,z+1.1,2.2,.16,4.2,'metal',note='truck bed'); box(x-1.05,.71,z+1.1,.08,.6,4.2,'wood'); box(x+1.05,.71,z+1.1,.08,.6,4.2,'wood'); box(x,.71,z+3.16,2.2,.6,.08,'wood'); box(x,1.31,z+1.1,2.14,1.15,4.1,'canvas',note='tarpaulin')
    box(x,.55,z-2.0,2.05,.75,1.6,'metal',note='cab'); box(x,1.3,z-1.75,1.95,.85,1.1,'metal'); box(x,.55,z-3.1,1.7,.7,.7,'metal',note='bonnet')
    for a in (-.92,.92):
        for b in (-2.7,.2,2.3): box(x+a,0,z+b,.28,.82,.82,'canvas',note='wheel')
truck(-24,8)
box(-21.6,0,4.2,1.5,.85,.7,'wood',note='bench')
# Watchtower, east: ladder on the outer side, roofed platform
TX,TZ,TH=23.5,7,4.6
for a in (-1.35,1.35):
    for b in (-1.35,1.35): box(TX+a,0,TZ+b,.22,TH+2.3,.22,'wood')
box(TX,TH-.16,TZ,3.1,.16,3.1,'wood',note='tower deck'); box(TX,TH+2.3,TZ,3.7,.12,3.7,'metal',rx=5,note='tower roof')
box(TX-1.45,TH,TZ,.1,.95,3.0,'wood'); box(TX,TH,TZ-1.45,2.8,.95,.1,'wood'); box(TX,TH,TZ+1.45,2.8,.95,.1,'wood'); box(TX+1.45,TH,TZ-.95,.1,.95,1.0,'wood')
covers.append({'min':[TX-1.6,TH-.2,TZ-1.6],'max':[TX+1.6,TH+2.3,TZ+1.6],'sky':.7})
# Wire, with a gate to the south, a cut corner to the west and a gap by the stream bed to the north-east
def fence(x0,z0,x1,z1):
    import math
    L=math.hypot(x1-x0,z1-z0); r=0 if z0==z1 else 90; box((x0+x1)/2,0,(z0+z1)/2,L,2.3,.04,'fence',r=r); n=max(1,round(L/3))
    for i in range(n+1): box(x0+(x1-x0)*i/n,0,z0+(z1-z0)*i/n,.09,2.4,.09,'metal')
FENCES=((-32,22,-3.2,22,0),(3.2,22,32,22,0),(32,22,32,-14.5,90),(28,-22,-32,-22,180),(-32,-22,-32,14,270),(-32,18.4,-32,22,270)) # the last number is the way the top leans
for f in FENCES: fence(*f[:4])
box(-3.4,0,22,.4,2.6,.4,'concrete'); box(3.4,0,22,.4,2.6,.4,'concrete')
box(-1.4,.92,22.6,4.2,.14,.12,'wood',note='barrier arm'); box(-3.4,0,22.7,.35,1.05,.35,'metal')
# Cover in the yard
def bags(x,z,w,r=0,n=2):
    for k in range(n): box(x,.32*k,z,w-.12*k,.34,.62-.06*k,'canvas',r=r,note='sandbags')
bags(6.2,17.4,3.2); bags(-6.4,17.8,2.6,r=18); bags(1.6,-6.2,2.8); bags(17,2.4,2.6,r=90); bags(-13.2,-4.2,2.4,r=12)
for x,z,r in ((9.5,8.6,24),(-8.6,9.4,-14),(4,-14,8)): box(x,0,z,2.6,.95,.5,'concrete',r=r,note='barrier')
for x,z,y,s,r in ((-3.4,-11.6,0,1.1,10),(-2.2,-11.2,0,.9,-20),(-3.0,-11.5,1.1,.8,30),(20.4,-5.6,0,1.1,0),(20.6,-4.3,0,.9,15),(-16.8,17.8,0,1.2,5),(-15.4,18.2,0,1.0,40),(8.4,-7.6,0,.8,12),(26.8,-9.8,0,1.1,33)): box(x,y,z,s,s,s,'wood',r=r,note='crate')
for k,(w,y) in enumerate(((2.0,0),(1.6,.36),(1.1,.72))): box(26.4,y,16.6,4.6,.36,w,'wood',note='log pile')
for k,(w,y) in enumerate(((1.8,0),(1.3,.36))): box(-28.4,y,-6.4,w,.36,4.4,'wood',note='log pile')
cyl(2.2,0,4.6,.6,.86,'metal','fire barrel'); box(4.1,0,5.4,1.5,.42,.4,'wood',r=-60,note='bench'); box(.7,0,6.4,1.5,.42,.4,'wood',r=30,note='bench')
box(7.8,0,-3.6,1.7,.72,.9,'metal',note='generator'); box(7.8,.72,-3.6,.5,.3,.4,'metal')
for x,z in ((-5,21),(9.8,-5.2),(-8.4,-6.6)): box(x,0,z,.16,4.2,.16,'wood',note='lamp post'); box(x,4.06,z+.35,.08,.08,.8,'metal')
g=lambda id,name,nerve,helmet,route,weapon='volk',carries=None: {'id':id,'name':name,'weapon':weapon,'nerve':nerve,'radio':True,'helmet':helmet,**({'carries':carries} if carries else {}),'route':route}
s=lambda x,z,wait,do='walk',yaw=None,y=.02: {'p':[x,y,z],'wait':wait,'do':do,**({'yaw':yaw} if yaw is not None else {})}
guards=[
 g('walker','Varro',.6,True,[s(0,19,6,'look',180),s(-13,19.6,0),s(-29.6,16.2,5,'look',90),s(-30,0,0),s(-30,-14,4,'look',90),s(-22,-19.6,0),s(-4,-19.8,6,'smoke',0),s(8,-19.6,0),s(24,-18.6,4,'look',-45),s(29.4,-8,0),s(29.6,12,5,'look',-90),s(24,19.8,0),s(12,19.4,0)],carries='smoke'),
 g('inner','Kessel',.8,True,[s(1.2,3.4,34,'talk',-140),s(9.2,.4,0),s(9.4,-10.2,7,'look',-90),s(3,-9,0),s(-7.4,-8.0,5,'lean',180),s(-6,2,0)],'kestrel','flash'),
 g('fire','Dorn',.25,False,[s(3.1,3.5,40,'warm',135),s(-9,3.4,0),s(-19.9,5.0,45,'repair',90),s(-10,6,0)],'mora'),
 g('tower','Ilvar',.9,True,[s(TX-.6,TZ-.6,16,'look',35,TH+.02),s(TX+.4,TZ+.7,14,'look',200,TH+.02),s(TX-.7,TZ+.5,16,'look',115,TH+.02)],'halberd'),
 g('sleeper','Maro',.4,False,[{**s(-14.3,-13.6,999,'sleep',180,.07),'bed':[-13.2,.64,-15.6]}],carries='frag'),
]
chatter=[["How long since you slept in a bed?","A real one? Before the snow.","They said four weeks.","They say that every four weeks."],
 ["My boy wrote. He can count to a hundred now.","Write back.","And say what? That I guard a road nobody uses?"],
 ["You hear that wind? Sounds like someone singing.","Do not start.","I am only saying what it sounds like."],
 ["The old man in the village looked at me today.","And?","And nothing. He just looked. I would rather he had shouted."]]
# What is drawn: pieces from assets/props/outpost.glb (tools/blender/outpost.py), in the same places as the solids above
M=[]
def put(m,x,z,y=0,r=0,s=None): M.append({'m':m,'p':[round(x,3),y,round(z,3)],**({'r':r} if r else {}),**({'s':s} if s else {})})
put('barracks',-14.5,-13.25); put('leaf',-18.55,-16.965,.03,180); put('leaf',-10.45,-9.535,.03) # its two doors, standing open
put('watchroom',14.5,-12); put('shed',-24,8); put('truck',-24,8); put('tower',TX,TZ)
for x,z,w,r in ((6.2,17.4,3.2,0),(-6.4,17.8,2.6,18),(1.6,-6.2,2.8,0),(17,2.4,2.6,90),(-13.2,-4.2,2.4,12)): put('bags',x,z,r=r,s=[round(w/2.6,3),1,1])
for o in list(S):
    if o.get('note')=='barrier': put('tblock',o['p'][0],o['p'][2],r=o.get('r',0))
    if o.get('note')=='crate': k=o['d'][0]; put('crate',o['p'][0],o['p'][2],o['p'][1],o.get('r',0),[k,k,k])
put('logs',26.4,16.6); put('logs_low',-28.4,-6.4); put('barrel',2.2,4.6); put('bench',4.1,5.4,r=-60); put('bench',.7,6.4,r=30); put('generator',7.8,-3.6)
for x,z in ((-5,21),(9.8,-5.2),(-8.4,-6.6)): put('post',x,z)
put('pillar',-3.4,22); put('pillar',3.4,22,r=180); put('arm',-3.4,22.6)
put('bunk',-15.4,-15.7,.05); put('bunk_bare',-13.2,-15.7,.05); put('bunk',-11,-15.7,.05); put('table',-18.6,-10.6,.05); put('lockers',-19.4,-13.4,.05); put('desk',16.4,-13.9,.05); put('cabinet',11.75,-14.3,.05)
for x0,z0,x1,z1,r in FENCES:
    n=max(1,round((abs(x1-x0)+abs(z1-z0))/3)); q=(abs(x1-x0)+abs(z1-z0))/n
    for i in range(n+1): put('fpost',x0+(x1-x0)*i/n,z0+(z1-z0)*i/n,r=r)
    for i in range(n): put('wire',x0+(x1-x0)*(i+.5)/n,z0+(z1-z0)*(i+.5)/n,r=r,s=[round(q/3,3),1,1])
for o in S:
    if o['m']!='fence': o['seen']=False
# The village, outside the wire: terraces on the sunny side of the road, and a meadow with a herder's hut across it
SHAPE=[{'r':[22,60,70,110],'y':2.6,'fade':[14,14,20,18]},{'r':[40,76,68,110],'y':4.4,'fade':[10,12,16,14]},{'r':[12,56,38,72],'y':1.0,'fade':[7,6,2.2,2.2]},{'r':[13,78,36,92],'y':2.6,'fade':[8,3,2.2,2.4]},{'r':[42,56,64,72],'y':3.6,'fade':[3,7,7,2.4]},{'r':[41,78,66,93],'y':5.4,'fade':[3,3,8,3]},{'r':[14,99,60,112],'y':5.0,'fade':[9,4,8,8]},{'r':[-31,82,-12,104],'y':.8,'fade':10},{'p':[[0,0,72],[-1,.1,100],[-2,.4,124]],'w':3.4,'fade':5}]
def village():
    import math
    def at(x,z):
        for q in reversed(SHAPE):
            if 'r' in q and q['r'][0]<=x<=q['r'][2] and q['r'][1]<=z<=q['r'][3]: return q['y']
        return 0
    def solid(x,z,y,r,parts):
        a=math.radians(r); c,k=math.cos(a),math.sin(a)
        for u,v,y0,w,h,d,m in parts: box(x+u*c+v*k,y+y0,z-u*k+v*c,w,h,d,m,r=r); S[-1]['seen']=False
    def stand(kind,x,z,r=0,parts=()): y=at(x,z); put(kind,x,z,y,r); solid(x,z,y,r,parts)
    LOG=[(0,0,-1.6,8.6,9.2,7.2,'wood'),(0,4.25,-.5,8.4,1.4,1.3,'concrete'),(0,5.05,-.5,1.7,1.17,.3,'concrete'),(0,5.35,-.5,1.7,.95,.3,'concrete'),(0,5.65,-.5,1.7,.72,.3,'concrete')]
    STONE=[(0,0,-1.6,7.8,7.8,6.4,'concrete')]; BRICK=[(0,0,-1.6,8.2,10.6,6.8,'concrete')]
    HUT=[(0,0,-.6,5.2,3.1,3.8,'wood')]; BARN=[(0,0,-.6,7,4.6,4.6,'wood')]
    stand('house_brick',24,63,-62,BRICK); stand('house_stone',35,66,-118,STONE); stand('house_log',26,84,-82,LOG); stand('hut',16.5,82,-70,HUT)
    stand('house_stone',49,62,-140,STONE); stand('house_log',59,66,-104,LOG); stand('house_log',48,87,-74,LOG); stand('house_brick',61,86,-96,BRICK)
    stand('house_stone',22,105,-100,STONE); stand('barn',35,105,-24,BARN); stand('house_stone',49,106,-120,STONE); stand('barn',-24,96,68,BARN); stand('hut',-17,86,50,HUT); stand('hut',-27,86,20,HUT)
    for x,z,r in ((17.5,68,20),(32.6,59.2,10),(33.4,89,0),(-20.6,82.6,40),(54,79.6,0)): stand('woodpile',x,z,r,[(0,0,0,2.4,1.2,.5,'wood')])
    for x,z in ((-14,97),(-17.6,100.6),(-29,101),(30,109),(40.5,109.5)): y=at(x,z); put('hay',x,z,y,(x*37)%360); cyl(x,y-.1,z,2.2,2.3,'canvas'); S[-1]['seen']=False
    for x,z,r in ((29,70.6,8),(42.4,80,75),(-22,89.6,-20)): stand('washing',x,z,r)
    stand('cart',15.4,60,35,[(0,0,.3,1.5,.9,2.4,'wood')]); stand('well',36.6,59,0,[(0,0,0,1.5,.95,1.5,'concrete')])
    # Dry-stone walls hold up the terraces; rails keep the goats off the road
    def run(kind,x0,z0,x1,z1,h,y=None):
        L=math.hypot(x1-x0,z1-z0); n=max(1,round(L/3)); r=-math.degrees(math.atan2(z1-z0,x1-x0))
        for i in range(n):
            t=(i+.5)/n; x,z=x0+(x1-x0)*t,z0+(z1-z0)*t; Y=at(x,z) if y is None else y; put(kind,x,z,Y,round(r,1),[round(L/n/3,3),1,1])
        solid((x0+x1)/2,(z0+z1)/2,at((x0+x1)/2,(z0+z1)/2) if y is None else y,round(r,1),[(0,0,-.6,L,h+.6,.45 if kind=='drystone' else .12,'concrete' if kind=='drystone' else 'wood')])
    run('drystone',14,78.6,30,78.6,.8,2.6); run('drystone',42.6,57,42.6,70,.8,3.6); run('drystone',43,78.6,61,78.6,.8,5.4); run('drystone',16,99.6,27,99.6,.8,5.0); run('drystone',37,99.6,58,99.6,.8,5.0)
    run('rail',12.4,57,12.4,70,1.05,1.0); run('rail',-12.4,83,-12.4,103,1.05,.8); run('rail',-30.6,82.4,-13,82.4,1.05,.8); run('rail',-30.6,103.6,-13,103.6,1.05,.8)
village()
L={'name':'outpost','season':'summer','village':True,'title':'The outpost','lead':'Five soldiers, one radio net, and a fire they would rather not leave.','order':1,'spawn':[-44,.6,60],'spawnYaw':-42,'wind':[1.8,0,1.1],
 'menu':{'p':[15,5.2,40],'look':[-4,1.2,0]},'day':{'sky':.42,'sun':.45},'nav':[-80,-66,80,92],
 'terrain':{'seed':19,'area':[-430,-430,430,430],'fine':[-64,-60,84,122],'roll':5.5,'flats':[{'r':[-36,-26,36,26],'fade':20},{'r':[-6,20,6,74],'fade':18}],'mounds':[{'p':[-24,38],'d':[26,14],'h':2.4},{'p':[26,42],'d':[22,16],'h':2.0},{'p':[44,-6],'d':[14,40],'h':2.6}],'rim':[-150,-150,150,150],'shape':SHAPE},
 'solids':S,'models':M,'stairs':[],'ladders':[{'id':'tower-ladder','p':[TX+1.62,0,TZ+.55],'r':90,'h':TH}],'ziplines':[],'rappels':[],'uses':[],'targets':[],
 'ruts':[[[-2,122],[-1,100],[0,74],[.3,42],[0,25],[-2.2,17],[-8.5,13.6],[-16.5,14],[-22,15.6],[-24,11.5],[-24,9]]],
 'signs':[{'t':'STOP','p':[-3.4,1.7,22.22],'r':0,'w':.8},{'t':'STORE','p':[-8.94,2.3,-10.5],'r':90,'w':1.0}],'flags':[],
 'lamps':[{'p':[-5,3.95,21.7],'range':11},{'p':[9.8,3.95,-4.5],'range':11},{'p':[-8.4,3.95,-5.9],'range':11},{'p':[-14.5,2.5,-12.6],'range':8},{'p':[14.5,2.5,-12],'range':8},{'p':[2.2,1.0,4.6],'range':9,'fire':True}],
 'pines':[{'x':[-120,-37],'z':[-110,140],'n':1500,'leafy':.22,'thick':True},{'x':[37,120],'z':[-110,44],'n':950,'leafy':.22,'thick':True},{'x':[-37,37],'z':[-120,-27],'n':620,'leafy':.2,'thick':True},{'x':[-37,-9],'z':[30,72],'n':110,'leafy':.45},{'x':[9,37],'z':[27,48],'n':60,'leafy':.5},{'x':[6,84],'z':[44,122],'n':70,'leafy':.95},{'x':[82,140],'z':[44,140],'n':420,'leafy':.35,'thick':True},{'x':[-37,82],'z':[118,150],'n':330,'leafy':.4,'thick':True},{'x':[-250,-150],'z':[-250,250],'n':1100,'leafy':.12,'thick':True},{'x':[150,250],'z':[-250,250],'n':1100,'leafy':.12,'thick':True},{'x':[-150,150],'z':[-250,-150],'n':700,'leafy':.12,'thick':True},{'x':[-150,150],'z':[150,250],'n':700,'leafy':.12,'thick':True},{'x':[-400,400],'z':[-400,400],'n':3600,'leafy':.08,'thick':True}],
 'zones':[{'a':'room','min':[-20,-1,-17],'max':[-9,3,-9.5]},{'a':'room','min':[11,-1,-15],'max':[18,3,-9]},{'a':'forest','min':[-150,-20,28],'max':[150,40,150]},{'a':'forest','min':[-150,-20,-150],'max':[-36,40,28]},{'a':'forest','min':[36,-20,-150],'max':[150,40,28]}],
 'covers':covers,'kit':{'shepherd':10,'sable':2,'thrown':2,'smoke':1},'guards':guards,'alarms':[[10.86,1.35,-9.3]],
 'hides':[{'id':'logs','p':[-29.9,.02,-6.4],'label':'Hide him behind the logs'},{'id':'pile','p':[26.4,.02,18.4],'label':'Hide him behind the logs'},{'id':'truck','p':[-26.4,.02,10.4],'label':'Hide him behind the truck'},{'id':'hut','p':[19.4,.02,-13.2],'label':'Hide him behind the hut'}],
 'chatter':chatter}
json.dump(L,open(sys.argv[1],'w',encoding='utf8',newline='\n'),separators=(',',':'),ensure_ascii=False); print(len(S),'solids',len(M),'models')
