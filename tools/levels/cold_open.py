"""Lays out Mission 1, COLD OPEN, and writes its level file. Run `npm run nav` afterwards.
python tools/levels/cold_open.py missions/cold_open/level.json
North is minus z. Yaw 0 looks north, 90 west, 180 south, -90 east."""
import json, math, sys
from kit import Kit, Ground, DOOR, WIN
K=Kit(); box,cyl,put,wall=K.box,K.cyl,K.put,K.wall
COMMS,DOME=10,22
TERRAIN={'seed':41,'area':[-600,-600,600,600],'fine':[-175,-200,210,260],'cell':2.0,'roll':6,'flats':[],'mounds':[],'rim':[-270,-250,270,300],'shape':[
 {'p':[[26,COMMS,-106],[26,DOME,-133]],'w':45,'fade':14},                                                                 # the slope between the two terraces
 {'p':[[-260,24,-150],[-150,32,-120],[-70,44,-205],[30,46,-215],[140,42,-200],[260,30,-170]],'w':30,'fade':70},          # the ridge
 {'p':[[-270,1.4,-78],[-140,1.0,-67],[-75,.4,-62],[0,.2,-58],[75,.2,-60],[160,-1.4,-58],[270,-3.4,-62]],'w':9,'fade':46},      # the valley the stream runs in
 {'p':[[-152,30,-113],[-110,36,-150],[-60,42.5,-176],[-14,45,-180],[24,45,-178]],'w':2.2,'fade':7},                        # goat path to the cliff top
 {'p':[[-152,30,-113],[-146,18,-92],[-134,6,-76],[-118,-1.2,-66]],'w':1.8,'fade':8},                                      # and down to the stream
 {'r':[-10,-172,50,-132],'y':DOME,'fade':[10,1.6,10,12]},                                                                 # dome terrace under the cliff
 {'r':[-20,-108,72,-70],'y':COMMS,'fade':[22,12,12,12]},                                                                             # comms terrace
 {'p':[[20,COMMS,-107],[20,DOME,-133]],'w':1.9,'fade':3},                                                                 # steep way up to the dome
 {'p':[[-3,COMMS,-106.5],[-4,DOME,-134]],'w':1.4,'fade':3},                                                                 # cable run, a second way up that the camera does not watch
 {'r':[-72,-50,74,50],'y':0,'fade':16},                                                                                   # the yard
 {'p':[[0,0,-64.5],[0,COMMS,-84]],'w':2.0,'fade':3.5},                                                                    # foot way from the bridge
 {'p':[[62,0,-46],[62,.2,-67],[58,COMMS,-92]],'w':2.8,'fade':4},                                                          # vehicle way
 {'p':[[-250,-2.4,-78],[-140,-2.7,-67],[-75,-3,-62],[0,-3.2,-58],[75,-3.5,-60],[160,-5,-58],[260,-7,-62]],'w':2.6,'fade':6}, # the stream
 {'p':[[-95,2.8,12],[-96,2.8,44]],'w':2.5,'fade':10},                                                                     # bank that hides the wire behind the generator
 {'p':[[0,0,42],[0,.2,80],[18,2.5,118],[62,6,152],[110,9,185],[150,11,235],[170,12,300]],'w':4,'fade':8}]}                 # the road
G=Ground(TERRAIN); g=G.height
def low(x,z,r=1.2): return min(g(x+a,z+b) for a in (-r,0,r) for b in (-r,0,r))
covers=[]; zones=[]; lamps=[]; doors=[]; cams=[]
def room(x0,z0,x1,z1,y,h,sky=.1): covers.append({'min':[x0,y-1,z0],'max':[x1,y+h+.1,z1],'sky':sky}); zones.append({'a':'room','min':[x0,y-1,z0],'max':[x1,y+h,z1]})
def lamp(x,y,z,range,circuit='main',**k): lamps.append({'p':[round(x,2),round(y,2),round(z,2)],'range':range,'circuit':circuit,**k})
def door(id,name,x,y,z,r,w=1.04,h=2.1,m='wood',**k): doors.append({'id':id,'name':name,'p':[x,y,z],'w':w,'h':h,'r':r,'m':m,**k})
def cam(id,name,x,y,z,r,sweep=70,period=14,range=24): cams.append({'id':id,'name':name,'p':[x,y,z],'r':r,'sweep':sweep,'period':period,'range':range})
def post(x,z,r=0,range=13,y=None):
    y=g(x,z) if y is None else y; a=math.radians(r); box(x,y,z,.16,4.2,.16,'wood',note='lamp post',seen=False); put('post',x,z,y,r); lamp(x+.7*math.sin(a),y+3.95,z+.7*math.cos(a),range)
def bags(x,z,w,r=0,y=0):
    for k in range(2): box(x,y+.32*k,z,w-.12*k,.34,.62-.06*k,'canvas',r=r,note='sandbags',seen=False)
    put('bags',x,z,y,r,[round(w/2.6,3),1,1])
def crate(x,z,s=1.1,r=0,y=0): box(x,y,z,s,s,s,'wood',r=r,note='crate',seen=False); put('crate',x,z,y,r,[s,s,s])
def tblock(x,z,r=0,y=0): box(x,y,z,2.6,.95,.5,'concrete',r=r,note='barrier',seen=False); put('tblock',x,z,y,r)
def thing(m,x,z,w,h,d,mat,y=0,r=0): box(x,y,z,w,h,d,mat,r=r,note=m,seen=False); put(m,x,z,y,r)
def pile(x,z,r=0,y=0):
    for w,q in ((2.0,0),(1.6,.36),(1.1,.72)): box(x,y+q,z,4.6,.36,w,'wood',r=r,note='log pile',seen=False)
    put('logs',x,z,y,r)

# --- Buildings of the kit -----------------------------------------------------------------------
def hut(id,cx,cz,name,beds):
    """Sleeping hut: two doors, bunks along the north wall."""
    S=len(K.S); x0,x1,z0,z1,h,T=cx-5.5,cx+5.5,cz-3.75,cz+3.75,2.75,.2
    wall('x',z0+T/2,x0,x1,h,'wood',[DOOR(cx-3.5)]); wall('x',z1-T/2,x0,x1,h,'wood',[DOOR(cx+3.5),WIN(cx-2)]); wall('z',x0+T/2,z0+T,z1-T,h,'wood'); wall('z',x1-T/2,z0+T,z1-T,h,'wood',[WIN(cz+.05)])
    box(cx,0,cz,10.98,.05,7.48,'wood',note='floor'); box(cx,h-.02,cz,10.95,.12,7.45,'wood',note='ceiling'); box(cx,h+.12,cz,11.9,.14,8.5,'metal',rx=4,note='roof')
    for i,x in enumerate((cx-.9,cx+1.3,cx+3.5)):
        z=cz-2.45; box(x,.05,z,.95,.45,2.0,'wood'); box(x,.5,z,.85,.14,1.9,'canvas'); box(x,1.35,z,.95,.08,2.0,'wood'); box(x,1.43,z,.85,.12,1.9,'canvas')
        for a in (-.45,.45):
            for b in (-.96,.96): box(x+a,.05,z+b,.07,1.6,.07,'wood')
        put('bunk' if i in beds else 'bunk_bare',x,z,.05)
    box(cx-4.1,.05,cz+2.65,1.6,.72,.8,'wood'); put('table',cx-4.1,cz+2.65,.05); box(cx-4.9,.05,cz-.15,.7,1.9,1.4,'metal'); put('lockers',cx-4.9,cz-.15,.05)
    for o in K.S[S:]: o['seen']=False
    put('barracks',cx,cz); room(x0,z0,x1,z1,0,h); lamp(cx,2.5,cz+.6,8)
    door(f'{id}-south',f'{name} door',cx+3.5,.03,z1-T/2,0,bar=True); door(f'{id}-north',f'{name} back door',cx-3.5,.03,z0+T/2,180,bar=True)
    return [[round(cx+q,2),.64,round(cz-2.35,2)] for q in (-.9,1.3,3.5)]
A=hut('hut-a',-42,-34,'Hut one',(0,2)); B=hut('hut-b',-24,-36,'Hut two',(0,1,2))

TH=4.6
def tower(id,x,z,s):
    """Watchtower. `s` is 1 with the ladder on its east side, -1 on its west."""
    S=len(K.S)
    for a in (-1.35,1.35):
        for b in (-1.35,1.35): box(x+a,0,z+b,.22,TH+2.3,.22,'wood')
    box(x,TH-.16,z,3.1,.16,3.1,'wood',note='tower deck'); box(x,TH+2.3,z,3.7,.12,3.7,'metal',rx=5*s,note='tower roof')
    box(x-1.45*s,TH,z,.1,.95,3.0,'wood'); box(x,TH,z-1.45,2.8,.95,.1,'wood'); box(x,TH,z+1.45,2.8,.95,.1,'wood'); box(x+1.45*s,TH,z-.95*s,.1,.95,1.0,'wood')
    for o in K.S[S:]: o['seen']=False
    put('tower',x,z,0,0 if s>0 else 180); covers.append({'min':[x-1.6,TH-.2,z-1.6],'max':[x+1.6,TH+2.3,z+1.6],'sky':.7}); lamp(x,TH+2.05,z,7)
    return {'id':id,'p':[round(x+1.62*s,2),0,round(z+.55*s,2)],'r':90*s,'h':TH}
ladders=[tower('tower-w',-62,-14,1),tower('tower-e',64,-14,-1)]

# --- Grey-box buildings ---------------------------------------------------------------------------
def shell(x0,z0,x1,z1,y,h,m,north=(),south=(),west=(),east=(),t=.25,flat=True,floor='concrete'):
    cx,cz=(x0+x1)/2,(z0+z1)/2
    wall('x',z0+t/2,x0,x1,h,m,north,y,t); wall('x',z1-t/2,x0,x1,h,m,south,y,t); wall('z',x0+t/2,z0+t,z1-t,h,m,west,y,t); wall('z',x1-t/2,z0+t,z1-t,h,m,east,y,t)
    box(cx,y-.4,cz,x1-x0-.02,.44,z1-z0-.02,floor,note='floor')
    if flat: box(cx,y+h,cz,x1-x0+.5,.28,z1-z0+.5,'concrete',note='roof')
    else: box(cx,y+h-.02,cz,x1-x0-.05,.1,z1-z0-.05,m,note='ceiling'); box(cx,y+h+.16,cz,x1-x0+.9,.14,z1-z0+1,'metal',rx=4,note='roof')
def table(x,z,w=1.6,d=.8,y=0,r=0): box(x,y+.68,z,w,.06,d,'wood',r=r,note='table'); a=math.radians(r); [box(x+u*math.cos(a)+v*math.sin(a),y,z-u*math.sin(a)+v*math.cos(a),.07,.68,.07,'wood',r=r) for u in (-w/2+.1,w/2-.1) for v in (-d/2+.1,d/2-.1)]
def bench(x,z,w=1.6,y=0): box(x,y+.4,z,w,.05,.32,'wood'); box(x-w/2+.15,y,z,.07,.4,.28,'wood'); box(x+w/2-.15,y,z,.07,.4,.28,'wood')
# Mess: long tables, a kitchen end with the stove's pipe above the roof
shell(15,-39,29,-30,0,2.9,'wood',south=[DOOR(18.5),WIN(22),WIN(25.5)],north=[DOOR(27),WIN(19)],west=[WIN(-34.5)],flat=False,floor='wood'); room(15,-39,29,-30,0,2.9); lamp(19.5,2.6,-34.5,8.5); lamp(25.5,2.6,-35.5,7)
door('mess-south','Mess door',18.5,.04,-30.125,0,bar=True); door('mess-north','Kitchen door',27,.04,-38.875,180,bar=True)
for z in (-35.8,-33): table(20,z,3.2,.8,.04); bench(20,z-.65,3,.04); bench(20,z+.65,3,.04)
box(28.1,.04,-34,1.0,.9,3.4,'metal',note='stove'); cyl(28.2,.9,-35,.18,3.6,'metal','pipe'); wall('z',24.2,-38.75,-34.6,2.88,'wood',[(-37.2,-36.1,0,2.15)],.04,.12); box(22.4,.04,-38.3,2.4,1.8,.5,'wood',note='shelf')
# Generator house: noise that hides noise. Its back door looks at the wire
shell(-64,29,-56,36,0,2.8,'concrete',east=[DOOR(31)],west=[DOOR(33.4)],south=[WIN(-60)],north=[WIN(-60,1.6)]); room(-64,29,-56,36,0,2.8); lamp(-60,2.5,32.6,7.5)
door('gen-front','Generator house',-56.125,.04,31,90,m='metal'); door('gen-back','Generator house back door',-63.875,.04,33.4,-90,m='metal',lock='pick')
thing('generator',-60,32.4,1.7,.72,.9,'metal',.04); box(-60,.04,32.4,2.4,.02,1.6,'metal'); cyl(-60.6,.7,32.0,.14,3.4,'metal','exhaust'); cyl(-62.9,.04,30.2,.9,1.3,'metal','fuel'); cyl(-61.8,.04,30.0,.6,.88,'metal','drum'); box(-56.9,.04,34.9,.5,1.5,1.2,'metal',note='switchboard')
# Motor pool: a shed on posts, a second truck on blocks, a workbench
X,Z=46,20
S0=len(K.S)
for x in (-3.6,3.6):
    for z in (-5,0,5): box(X+x,0,Z+z,.2,3.1,.2,'wood')
box(X,3.05,Z,8.4,.14,11.2,'metal',rz=-4,note='shed roof'); wall('z',X-3.7,Z-5.2,Z+5.2,2.2,'metal')
for a,b,w,h,d,m,y in ((0,1.1,2.2,.76,4.2,'metal',.55),(0,1.1,2.14,1.15,4.1,'canvas',1.31),(0,-2,2.05,1.6,1.6,'metal',.55),(0,-3.1,1.7,.7,.7,'metal',.55)): box(X+a,y,Z+b,w,h,d,m)
for a in (-.92,.92):
    for b in (-2.7,.2,2.3): box(X+a,0,Z+b,.28,.82,.82,'canvas')
for o in K.S[S0:]: o['seen']=False
put('shed',X,Z); put('truck',X,Z); covers.append({'min':[X-4.3,-1,Z-5.7],'max':[X+4.3,3.6,Z+5.7],'sky':.5}); lamp(X+2.9,2.8,Z-3,8)
table(X+3,Z+4.4,1.5,.7); crate(X+6.5,Z+3,1.1,8); crate(X+6.4,Z+4.4,.9,30); crate(X+6.5,Z+3.1,.8,-14,1.1); thing('barrel',X+6.2,Z-3.4,.6,.86,.6,'metal'); thing('barrel',X+6.9,Z-2.8,.6,.86,.6,'metal')
# Main gate with its booth
for x in (-3.6,3.6): box(x,0,50,.4,2.6,.4,'concrete',seen=False)
put('pillar',-3.6,50); put('pillar',3.6,50,r=180); shell(-8.4,45.4,-5.4,48.6,0,2.4,'wood',east=[DOOR(46.3)],north=[WIN(-6.9)],south=[WIN(-6.9,1.6)],t=.15,floor='wood'); room(-8.4,45.4,-5.4,48.6,0,2.4,.2); lamp(-6.9,2.2,47,5); table(-7.6,48.1,1.3,.5,.04)
door('gate','Gate',0,.92,50.35,0,w=6.6,h=.0+.02,gate=True)
bags(5.6,47,3); bags(-1.5,39,2.8,90); tblock(3.4,57,20,round(g(3.4,57),2)); tblock(-3.6,63,-16,round(g(-3.6,63),2))

# --- Yard -----------------------------------------------------------------------------------------
thing('barrel',0,-10,.6,.86,.6,'metal'); lamps.append({'p':[0,1.0,-10],'range':9,'fire':True}); thing('bench',2.0,-9.0,1.5,.42,.4,'wood',r=-60); thing('bench',-1.6,-8.2,1.5,.42,.4,'wood',r=30)
for a in ((-14,43,180),(9,43,180),(-34,-26,0),(9,-28,0),(-52,26,0),(33,34,180),(56,-34,0),(-4,-47,0),(27,6,90)): post(*a)
for a in ((-20,8,2.6,14),(11,-19,3),(-34,14,2.6,80),(-10,-22,2.8,0),(30,-14,2.6,-70),(-46,2,2.8,10),(57,2,2.8,90)): bags(*a)
for a in ((-12,24,12),(14,22,-18),(-26,32,90),(18,-4,75),(-52,-22,0),(44,-24,30),(60,30,80)): tblock(*a)
for a in ((-7,-31,1.1,10),(-5.8,-30.4,.9,-20),(-6.9,-31,.8,30,1.1),(34,-37,1.2,5),(34.2,-35.6,1,40),(-52.6,36,1.1),(-52.4,34.6,.9,15),(-33,3,1.1,24),(-32,4,.9),(22,30,1.1,12),(23.3,30.4,1,-8),(-47.4,-44,1.1,3),(12,-44,1.1,-12),(13.3,-44.4,.9,20),(-66,8,1.1,30),(-66.4,-34,1.1,9),(68,-30,1,17),(67.6,14,1.1,-9)): crate(*a)
pile(-14,-45.6,0); pile(50,-44.6,0); pile(-68.4,20,90); pile(66,40,90); pile(33.5,-22,90)
thing('logs_low',-56,-44,1.8,.72,4.4,'wood',r=0)

# --- Comms block ------------------------------------------------------------------------------------
Y=COMMS
shell(6,-100,32,-88,Y,3,'concrete',south=[DOOR(12),WIN(8.4),WIN(27)],north=[(10.2,11.8,1.75,2.35),(27.5,28.5,0,1.42)],west=[DOOR(-94)],east=[DOOR(-94)]); room(6,-100,32,-88,Y,3,.06)
W=lambda *a,**k: wall(*a,h=3,m='concrete',y=Y,t=.15,**k)
W('x',-95,6.25,31.75,holes=[DOOR(11),DOOR(19),DOOR(24.6)]); W('x',-93,6.25,31.75,holes=[(11.2,12.8,0,2.3),DOOR(25)]); W('z',16,-99.75,-95.07); W('z',22,-99.75,-95.07); W('z',18,-92.93,-88.25)
F=Y+.04
door('comms-south','Comms block',12,F,-88.125,0,m='metal',bar=True); door('comms-west','Comms side door',6.125,F,-94,90,m='metal',lock='pick'); door('comms-east','Comms end door',31.875,F,-94,-90,m='metal',lock='pick')
door('security','Security room',11,F,-95,0,bar=True); door('stores-door','Store room',19,F,-95,0); door('server-door','Server room',24.6,F,-95,0,m='metal',lock='code'); door('office','Office',25,F,-93,0); door('hatch','Cable hatch',28,F,-99.875,180,w=.96,h=1.36,m='metal',lock='pick')
box(11,F,-98.9,3.4,.74,.8,'wood',note='desk'); [box(9.8+i*1.2,F+.74,-99.1,.95,.62,.12,'metal',note='screen') for i in range(3)]; box(11,F,-97.8,.5,.45,.5,'canvas',note='chair'); box(14.9,F,-97.4,.7,1.9,1.6,'metal',note='cabinet'); box(7,F,-96,.9,.74,.6,'wood')
for x in (23.2,26.0,30.9): box(x,F,-98.2,.8,2.05,2.2,'metal',note='server rack')
box(30.7,F,-95.9,1.4,.74,.7,'metal',note='terminal'); box(30.7,F+.74,-95.75,.6,.45,.1,'metal',note='screen')
box(17.0,F,-98.7,1.0,1.9,1.8,'wood',note='shelf'); box(20.8,F,-98.9,1.6,1.0,1.2,'wood',note='boxes')
box(16.6,F,-90.3,.9,1.9,1.8,'metal',note='lockers'); bench(8.6,-92.3,2.4,F); table(8.6,-89.4,1.6,.8,F); table(29.6,-90.4,1.8,.9,F); box(19.2,F,-90.4,1,1.9,2.4,'metal',note='files'); box(27.6,F,-90.4,.5,.45,.5,'canvas',note='chair')
for x,z,r in ((9,-94,6.5),(20,-94,6.5),(30,-94,6),(11,-97,6),(19,-97.4,5.5),(27.6,-96.6,6),(11,-90.6,6.5),(25,-90.6,6.5)): lamp(x,Y+2.75,z,r,'comms')
lamp(12,Y+2.7,-87.5,11,'comms'); lamp(5.5,Y+2.7,-91,8,'comms'); box(5.88,Y+1.38,-91.4,.18,.56,.4,'metal',note='fuse box',seen=False)
box(36.2,Y,-97.2,3,2.2,2.2,'metal',note='cooling plant'); box(36.4,Y,-92,2.4,1.1,1.4,'metal',note='cooling plant'); crate(3,-97.6,1.1,10,Y); crate(3.2,-96.2,.9,-20,Y); crate(-8,-88,1.2,14,Y); bags(1.5,-80.5,2.8,60,Y); bags(16,-80,3,0,Y); tblock(-12,-98,60,Y); tblock(46,-80,20,Y); crate(52,-101,1.2,8,Y); crate(53.4,-100.6,1,30,Y); pile(28,-104.8,0,Y); pile(36.5,-107,0,Y)
# The mast: four legs, a cage to climb, and the wire that runs over the whole base
MX,MZ,MH=42,-92,22
for a in (-1.2,1.2):
    for b in (-1.2,1.2): box(MX+a,Y-.3,MZ+b,.16,MH+.3,.16,'metal')
for k in range(1,11):
    for a in (-1.2,1.2): box(MX+a,Y+k*2,MZ,.06,.06,2.4,'metal'); box(MX,Y+k*2,MZ+a,2.4,.06,.06,'metal')
box(MX,Y+MH-.1,MZ,3,.1,3,'grating',note='mast deck'); box(MX,Y+MH+.95,MZ-1.45,3,.05,.05,'metal'); box(MX+1.45,Y+MH+.95,MZ,.05,.05,3,'metal')
for a,b in ((1.45,-1.45),(-1.45,-1.45),(1.45,1.45),(-1.45,1.45)): box(MX+a,Y+MH,MZ+b,.06,1,.06,'metal')
cyl(MX+.9,Y+MH,MZ-.9,.12,8,'metal','antenna'); box(MX,Y+MH+2.35,MZ+.9,.1,.1,.6,'metal'); box(MX,Y+MH,MZ+.65,.08,2.4,.08,'metal',note='zip post')
ladders.append({'id':'mast','p':[MX-1.5,Y,MZ],'r':-90,'h':MH}); lamps.append({'p':[MX+.9,Y+MH+8.1,MZ-.9],'range':1.5}) # a red light no switch down here reaches
ZIP={'id':'mast-zip','a':[MX,Y+MH+2.24,MZ+1.1],'b':[38,2.65,6]}; box(38,0,6.6,.2,3.2,.2,'wood',note='zip anchor')

# --- Radar ------------------------------------------------------------------------------------------
Y=DOME
cyl(20,Y-.3,-154,20,3.3,'concrete','drum'); K.S.append({'s':'dome','p':[20,Y+3,-154],'d':[19.4,9.6],'m':'metal','note':'radome'})
shell(14,-145,26,-138,Y,2.9,'concrete',south=[DOOR(17),WIN(22,1.8)],west=[DOOR(-142.6)],east=[WIN(-141.5)]); room(14,-145,26,-138,Y,2.9,.08)
F=Y+.04; door('dome-south','Radar control',17,F,-138.125,0,m='metal',bar=True); door('dome-west','Radar control side door',14.125,F,-142.6,90,m='metal',lock='pick')
box(21.5,F,-143.9,3.4,.9,.8,'metal',note='radar console'); [box(20.4+i*1.1,F+.9,-144.1,.9,.6,.14,'metal',note='screen') for i in range(3)]; box(25,F,-139.2,.8,1.9,1.2,'metal',note='cabinet'); table(24.6,-141.6,.9,1.4,F); box(21.5,F,-142.6,.5,.45,.5,'canvas',note='chair')
lamp(20,Y+2.65,-141.5,8); lamp(17,Y+2.7,-137.4,9); box(36,Y,-150,3.2,1.8,2.2,'metal',note='cooling plant'); crate(8.6,-139.6,1.1,20,Y); crate(9.8,-139.2,.9,-10,Y); bags(27,-133.6,2.8,10,Y); crate(33,-139,1.2,33,Y); pile(2,-150,90,Y)
# Beams out over the cliff, and the rope
TOP=round(max(g(20,-175),g(18.6,-176),g(21.4,-176))+.12,2)
box(20,TOP-.12,-173.4,2.6,.12,5,'wood',note='rope deck'); [box(20+a,TOP-.34,-174.2,.2,.22,7,'wood',note='beam') for a in (-1,1)]; box(20,TOP,-175.6,.24,1.0,.24,'wood',note='anchor')
RAPPEL={'id':'cliff','p':[20,TOP,-170.95],'r':0,'h':round(TOP-Y-.05,2)}
crate(24,-168.6,1.1,12,Y); crate(16.4,-168.8,1.1,-6,Y); box(20,Y,-165.6,5,1.2,.5,'concrete',note='snow wall')

# --- Stream, culvert, bridges -----------------------------------------------------------------------
CY=-2.98; T0,T1,CZ=-82,-68,-62.0 # tunnel floor, its ends, its middle
for s in (-1,1): box((T0+T1)/2,CY-.5,CZ+s*.95,T1-T0,1.8,.3,'concrete',note='culvert wall')
box((T0+T1)/2,CY-.4,CZ,T1-T0,.42,1.7,'concrete',note='culvert floor'); box((T0+T1)/2,CY+1.3,CZ,T1-T0,.35,2.2,'concrete',note='culvert roof')
for x in (T0+.15,T1-.15): box(x,CY+1.6,CZ,.4,.6,4.4,'concrete',note='culvert head'); [box(x,CY-.6,CZ+s*2.0,.4,2.4,1.8,'concrete') for s in (-1,1)]
for s in (-1,1): box((T0+T1)/2,CY-.6,CZ+s*5.1,T1-T0-.6,2.45,8,'snow',note='fill')
box((T0+T1)/2,CY+1.6,CZ,T1-T0-.6,.3,18,'snow',note='fill'); FILL=CY+1.9
box(0,-.2,-58,2.2,.2,15.6,'wood',note='footbridge'); [box(a,0,-58,.08,1.0,15.4,'wood') for a in (-1.06,1.06)]
for z in (-62,-54): box(0,-3.6,z,2.2,3.4,.3,'wood')
box(62,-.25,-58,5.2,.27,17,'concrete',note='bridge'); [box(62+a,0,-58,.3,.6,17,'concrete') for a in (-2.5,2.5)]
line=next(q for q in TERRAIN['shape'] if q['p' if 'p' in q else 'r'][0]==[-250,-2.4,-78])['p']
def bed(x):
    for a,b in zip(line,line[1:]):
        if a[0]<=x<=b[0]: t=(x-a[0])/(b[0]-a[0]); return a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t
for i in range(34):
    x=-168+i*10.4
    if T0-6<x<T1+6 or 56<x<68: continue
    y,z=bed(x); y1,z1=bed(x+.1); box(x,y-.28,z,10.6,.32,2.6,'water',r=-math.degrees(math.atan2(z1-z,.1)),rz=0,note='ice')

# --- The wire ----------------------------------------------------------------------------------------
H=2.3
def fence(pts,lean=1):
    """Panels up to 3 m, each standing on its own piece of ground and each cuttable."""
    for (x0,z0),(x1,z1) in zip(pts,pts[1:]):
        L=math.hypot(x1-x0,z1-z0); n=max(1,round(L/3)); r=math.degrees(math.atan2(-(z1-z0),x1-x0))
        for i in range(n):
            a,b=i/n,(i+1)/n; hs=[]
            for k in range(7): t=a+(b-a)*k/6; x,z=x0+(x1-x0)*t,z0+(z1-z0)*t; y=g(x,z); hs.append(max(y,FILL) if T0<x<T1 and abs(z-CZ)<9 else y)
            y0,h=min(hs)-.05,max(hs)-min(hs)+H+.05; x,z=x0+(x1-x0)*(a+b)/2,z0+(z1-z0)*(a+b)/2
            box(x,y0,z,L/n,h,.04,'fence',r=r,cut=True); put('wire',x,z,y0,r,[round(L/n/3,3),round(h/H,3),1])
            X,Z_=x0+(x1-x0)*a,z0+(z1-z0)*a; box(X,y0,Z_,.09,h+.1,.09,'metal',r=r,seen=False); put('fpost',X,Z_,y0,r,[1,round((h+.1)/2.4,3),1])
        box(x1,y0,z1,.09,h+.1,.09,'metal',seen=False); put('fpost',x1,z1,y0,r,[1,round((h+.1)/2.4,3),1])
fence([(-3.8,50),(-75,50),(-75,-104),(-24,-113),(-15,-134),(-14.5,-171.5)]); fence([(3.8,50),(75,50),(75,-110),(55,-128),(54.5,-171.5)])

# --- Way out ----------------------------------------------------------------------------------------
EX=[200,round(g(200,150),2),150]; cyl(200,EX[1]-.2,150,1.5,.55,'concrete','cairn',seen=False); cyl(200.1,EX[1]+.3,150,1.05,.5,'concrete',seen=False); cyl(199.95,EX[1]+.75,150.05,.6,.45,'concrete',seen=False);
STONES=[]
for n,rad,up,size in ((7,.62,-.12,.36),(6,.44,.2,.3),(5,.27,.48,.26),(3,.12,.74,.22),(1,0,.98,.17)):
    for i in range(n): a=i/n*6.283+up*5; STONES.append([(i*2+n)%6,round(200+math.sin(a)*rad,3),round(EX[1]+up+(i%2)*.05,3),round(150+math.cos(a)*rad,3),round(a*1.7+i,2),round(size*(.85+.3*((i*37+n)%10)/10),3)])
cyl(200,EX[1]+1.1,150,.05,1.7,'wood','cairn stick')

# --- Cameras ----------------------------------------------------------------------------------------
def pole(x,z,h,y=0): box(x,y,z,.12,h,.12,'metal',note='camera pole')
pole(-72.6,-47,3.7); cam('cam-stream','Camera one, stream',-72.75,3.55,-47.1,62,56,13,24)
pole(6.4,44.2,3.9); cam('cam-gate','Camera two, gate',6.4,3.8,44.45,172,70,15,26)
pole(-8,-49,3.7); cam('cam-bridge','Camera three, footbridge',-7.85,3.6,-49,-120,70,14,22)
cam('cam-comms','Camera four, comms door',14.4,COMMS+2.75,-87.75,168,90,16,20)
cam('cam-corridor','Camera five, corridor',31.55,COMMS+2.6,-93.4,82,20,12,24)
cam('cam-dome','Camera six, radar',23.6,DOME+2.7,-137.75,176,80,15,22)
cam('cam-pool','Camera seven, motor pool',41.9,3.3,14.6,60,80,17,22)

# --- Men --------------------------------------------------------------------------------------------
def s(x,z,wait=0,do='walk',yaw=None,y=None,**k): return {'p':[round(x,2),round((g(x,z) if y is None else y)+.02,2),round(z,2)],'wait':wait,'do':do,**({'yaw':yaw} if yaw is not None else {}),**k}
def man(id,name,nerve,helmet,route,weapon='volk',role=None,radio=True,carries=None): return {'id':id,'name':name,'weapon':weapon,'nerve':nerve,'radio':radio,'helmet':helmet,**({'carries':carries} if carries else {}),**({'role':role} if role else {}),'route':route}
def bed_(b,x,z): return {**s(x,z,999,'sleep',180,.05),'bed':b}
C=COMMS+.04; TW,TE=(-62,-14),(64,-14)
men=[
 man('first','Toll',.3,False,[s(-101,-56.5,70,'smoke',-100),s(-97.5,-56,16,'look',-60)],'sable'),
 man('gate-a','Varro',.7,True,[s(-2.4,46.6,40,'look',180),s(-2.6,46.2,25,'smoke',150)],role='post',weapon='mora'),
 man('gate-b','Brenn',.5,True,[s(3,45.6,26,'talk',90),s(7.4,40,0),s(20,40.4,8,'look',180),s(8,38,0)],carries='smoke'),
 man('west-tower','Ilvar',.9,True,[s(TW[0]-.6,TW[1]-.6,16,'look',70,TH),s(TW[0]-.5,TW[1]+.7,14,'look',130,TH),s(TW[0]+.3,TW[1]-.7,14,'look',-20,TH)],role='post',weapon='halberd'),
 man('east-tower','Corvin',.8,True,[s(TE[0]+.6,TE[1]+.6,16,'look',-60,TH),s(TE[0]+.4,TE[1]-.7,14,'look',30,TH),s(TE[0]-.4,TE[1]+.7,14,'look',150,TH)],role='post',weapon='halberd'),
 man('west','Adrik',.6,True,[s(-70,44,6,'look',90),s(-71,14,5,'look',90),s(-70.4,-24,0),s(-67,-47,7,'look',60),s(-54,-48.4,0),s(-33,-45,5,'smoke',0),s(-50,-24,0),s(-48,18,4,'look',90),s(-50,40,0)],carries='frag'),
 man('east','Ostan',.6,True,[s(69,45,6,'look',-90),s(70.4,10,5,'look',-90),s(70,-26,0),s(68,-46,7,'look',0),s(42,-47,5,'look',0),s(38,-28,0),s(53,-8,4,'smoke',90),s(55,28,0),s(40,42,5,'look',180)],carries='smoke'),
 man('fire-a','Dorn',.25,False,[s(1.0,-11.2,60,'talk',140),s(9.5,-12,0),s(11.6,-26,8,'look',0),s(6,-16,0)]),
 man('fire-b','Kessel',.8,True,[s(-1.0,-11.0,60,'warm',-130),s(-9,-18,0),s(-22,-22,6,'look',180),s(-12,-14,0)],weapon='mora'),
 man('cook','Pell',.2,False,[s(26.6,-33.4,50,'lean',-90,.04),s(20,-34.4,40,'warm',180,.04)],'sable'),
 man('mechanic','Fenn',.3,False,[s(43.6,16.4,55,'repair',-90),s(48.6,23.0,35,'repair',180),s(36,30,6,'smoke',90)],'brandt'),
 man('technician','Ruvo',.35,False,[s(-60,34.2,45,'repair',0,.04),s(-51,30,0),s(-49,8,6,'smoke',-90),s(-18,-6,0),s(-14,14,8,'look',180),s(-50,29,0)],'sable','technician'),
 man('operator','Lask',.4,False,[s(11,-97.2,600,'look',0,C)],'sable','operator'),
 man('inside','Orrin',.6,False,[s(9.6,-91.4,30,'lean',-90,C),s(12,-94,0,y=C),s(28.6,-94,9,'look',90,C),s(25,-92,0,y=C),s(27.4,-91.2,22,'look',180,C),s(20,-94,0,y=C)],weapon='kestrel',carries='flash'),
 man('terrace','Jorin',.7,True,[s(13,-85.2,24,'look',180),s(35,-86,4,'look',180),s(39,-100.6,6,'look',-90),s(21,-102.6,30,'smoke',62),s(2.6,-101.6,0),s(-6,-94,7,'look',90),s(1.6,-86,0)],weapon='halberd'),
 man('ramp','Tavik',.5,True,[s(57,-86,16,'look',180),s(66,-84,8,'look',-90),s(60,-100,10,'look',0)],weapon='kestrel',carries='smoke'),
 man('dome','Harl',.7,True,[s(41,-156,7,'smoke',-60),s(24,-166.8,6,'look',180),s(4,-160,6,'look',90),s(6,-141,0),s(9.5,-135.4,0),s(18.4,-135.6,16,'look',180),s(36,-137,0)],weapon='halberd',carries='frag'),
 man('sleeper-a','Maro',.4,False,[bed_(A[0],A[0][0]-.1,-32.2)]), man('sleeper-b','Sorin',.5,False,[bed_(A[2],A[2][0],-32.2)]),
 man('sleeper-c','Bask',.4,False,[bed_(B[0],B[0][0]-.1,-34.2)]), man('sleeper-d','Edran',.6,False,[bed_(B[1],B[1][0],-34.2)]),
 man('driver','Wenn',.2,False,[s(24,24.6,30,'smoke',90),s(20,-32,60,'warm',180,.04),s(27,31,20,'look',0)],'sable','driver')]
chatter=[["How long since you slept in a bed?","A real one? Before the snow.","They said four weeks.","They say that every four weeks."],
 ["Count the engines when they come over.","Why?","Eleven went out last night. Ten came back."],
 ["The children had a rope swing here. I found it under the snow.","What did you do with it?","Put it back."],
 ["My boy wrote. He can count to a hundred now.","Write back.","And say what? That I guard a dish?"]]
hides=[('first-drift',-103.4,-58.6,'Push him into the snowdrift'),('gen',-66.4,38.4,'Hide him behind the generator house'),('west-logs',-69.8,20,'Hide him behind the logs'),('hut-logs',-14,-47.4,'Hide him behind the logs'),('bridge',-2.6,-55.4,'Hide him under the footbridge'),('pool',53.6,25,'Hide him behind the crates'),('mess',31,-36.4,'Hide him behind the mess'),('comms',28,-106.3,'Hide him behind the logs'),('cooling',36.2,-99,'Hide him behind the cooling plant'),('stores',20.6,-97.6,'Hide him among the boxes'),('dome-logs',.2,-150,'Hide him behind the logs'),('east-logs',67.8,40,'Hide him behind the logs')]
box(-103.4,g(-103.4,-58.6)-.5,-59.6,3.4,1.25,1.3,'snow',r=12,rx=14,note='snowdrift')

START=lambda id,title,text,x,z,yaw,clock: {'id':id,'title':title,'text':text,'p':[x,round(g(x,z)+.1,2),z],'yaw':yaw,'clock':clock}
mission={
 'starts':[START('ridge','The ridge, 02:40','High ground to the north-west. The stream runs under the wire, the wire is close behind the generator, and an old goat path leads to the cliff above the dome.',-158,-117,-118,9600),
           START('road','The road, 02:53','Trees by the supply road. The truck stops at the bend at five to three to clear its lamps. There is room under the tarpaulin.',52,170,-30,10380)],
 'cameras':cams,
 'devices':[
  {'id':'generator','kind':'generator','p':[-60,.9,33.0],'r':0,'hold':1.6,'label':'Stop the generator'},
  {'id':'fuse','kind':'fuse','p':[5.8,COMMS+1.4,-91.4],'r':90,'hold':1.2,'label':'Pull the fuse of the comms block'},
  {'id':'server','kind':'server','p':[30.7,COMMS+1.0,-96.3],'r':180,'hold':2,'label':'Copy the strike list'},
  {'id':'console','kind':'radar','p':[21.5,DOME+1.1,-143.4],'r':180,'hold':5,'label':'Disable the radar'},
  {'id':'terminal-a','kind':'terminal','p':[-98.6,round(g(-98.6,-58.2)+.42,2),-58.2],'hold':.6,'label':'Take the field terminal'},
  {'id':'terminal-b','kind':'terminal','p':[-7.4,.82,48.0],'hold':.6,'label':'Take the field terminal'},
  {'id':'terminal-c','kind':'terminal','p':[24.6,DOME+.82,-141.4],'hold':.6,'label':'Take the field terminal'},
  {'id':'sable-dome','kind':'take','p':[24.6,DOME+.82,-141.9],'hold':.6,'label':'Take the pistol','gives':'sable'},
  {'id':'syringe-office','kind':'take','p':[29.6,COMMS+.82,-90.4],'hold':.6,'label':'Take the field dressing','gives':'syringe'},
  {'id':'syringe-mess','kind':'take','p':[21,.82,-33],'hold':.6,'label':'Take the field dressing','gives':'syringe'}],
 'objectives':[{'id':'list','text':'Copy the strike list from the server room','done':'copy'},{'id':'radar','text':'Disable the radar','done':'radar'}],
 'truck':{'way':[[170,12,300],[150,11,235],[110,9,185],[62,6,152],[18,2.5,118],[0,.2,80],[0,0,57.6],[0,0,40],[8,0,28],[31,0,25]],'speed':8.5,'yard':6,'due':10425,'driver':'driver',
  'stops':[{'at':3,'wait':48,'say':'Supply truck at the bend. Lamps are iced over, give me a minute.'},{'at':6,'wait':9,'say':'Supply for you. Open up, it is cold.','gate':'gate'}]},
 'desk':[11,COMMS,-97.2],
 'exit':{'p':EX,'radius':7,'text':'Reach the cairn east of the road','early':'Not yet. There is still work down there.'},
 'copy':{'seconds':90,'lines':[
  {'t':4,'text':'A list. Dates, and beside them, places.'},{'t':13,'text':'Upper Nareth. The mill. The bridge at Low Nareth.'},{'t':24,'text':'Tessel. I taught there one spring. Nineteen children.'},{'t':36,'text':'The well at Orrun. The bakery. They have marked the bakery.'},
  {'t':49,'text':'Ishkel, the school. Monday, before light. Lessons begin at eight.'},{'t':62,'text':'These are not targets. These are people I say good morning to.'},{'t':75,'text':'Yusuf, teacher. House above the orchard. Tomorrow.'},{'t':84,'text':'Tomorrow. Then I still have today.'}]},
 'names':[{'t':'Radar dome','p':[20,-154],'kids':'The egg','at':[-14,-153]},{'t':'Comms block','p':[19,-94],'kids':'Where the wires go','at':[12,-83]},{'t':'Mast','p':[42,-92],'kids':'Very tall!','at':[53,-101]},{'t':'Barracks','p':[-33,-36],'kids':'They sleep here','at':[-50,-27]},{'t':'Mess','p':[22,-34],'kids':'Smells of soup','at':[22,-21]},
  {'t':'Generator','p':[-60,32],'kids':'Brrrrr','at':[-54,26]},{'t':'Motor pool','p':[45,20],'kids':'Trucks','at':[50,28]},{'t':'Main gate','p':[0,50],'kids':'Do not go here','at':[4,61]},{'t':'Culvert','p':[-75,-62],'kids':'The secret way (cold)','at':[-80,-54]},{'t':'Extraction','p':[200,150],'kids':'Our stones','at':[192,142]}],
 'bounds':[-190,-200,230,220]}
L={'name':'cold_open','title':'COLD OPEN','lead':'A radar on the summer pasture guides the aircraft that bomb the valley. Copy the strike list, disable the radar, get out.','order':0,
 'spawn':mission['starts'][0]['p'],'spawnYaw':-118,'wind':[1.6,0,.8],'menu':{'p':[-96,20,70],'look':[0,6,-60]},'day':{'sky':.05,'sun':.08,'night':True},'nav':[-112,-176,112,172],'navCell':.2,'blocks':[[31,25,3.4,8.2,-80]],
 'terrain':TERRAIN,'solids':K.S,'models':K.M,'stairs':[],'ladders':ladders,'ziplines':[ZIP],'rappels':[RAPPEL],'uses':[],'targets':[],
 'stones':STONES,'ruts':[[[p[0],p[2]] for p in TERRAIN['shape'][-1]['p'][::-1]]+[[0,40],[8,28],[31,25]],[[31,25],[52,-6],[62,-46],[62,-67],[58,-92]]],
 'signs':[{'t':'STOP','p':[-3.6,1.7,50.22],'r':0,'w':.8},{'t':'COMMS','p':[13.6,COMMS+2.2,-87.98],'r':0,'w':1.1},{'t':'NO ENTRY','p':[18.4,DOME+2.2,-137.98],'r':0,'w':1.2},{'t':'POWER','p':[-55.98,1.9,32.4],'r':90,'w':1.0},{'t':'MESS','p':[20,2.3,-29.98],'r':0,'w':1.0}],'flags':[],'lamps':lamps,
 'pines':[{'x':[-175,-80],'z':[-56,230],'n':900},{'x':[80,210],'z':[-120,140],'n':620},{'x':[-80,-9],'z':[60,230],'n':430},{'x':[10,210],'z':[70,250],'n':900},{'x':[-175,-90],'z':[-200,-70],'n':240},{'x':[-90,200],'z':[-205,-178],'n':70},{'x':[-14,64],'z':[-130,-112],'n':40},{'x':[-560,560],'z':[-560,560],'n':2600}],
 'zones':zones+[{'a':'forest','min':[-270,-20,56],'max':[270,60,300]},{'a':'forest','min':[-270,-20,-52],'max':[-80,60,56]},{'a':'forest','min':[80,-20,-250],'max':[270,60,56]}],
 'covers':covers+[{'min':[T0,CY-1,CZ-.8],'max':[T1,CY+1.4,CZ+.8],'sky':.12}],'kit':{'shepherd':8,'thrown':2},'guards':men,'alarms':[[-5.33,1.35,47.4],[17.4,1.35,-29.9],[10.9,COMMS+1.35,-87.9]],
 'hides':[{'id':i,'p':[x,round(g(x,z)+.02 if i!='stores' else COMMS+.06,2),z],'label':t} for i,x,z,t in hides],'doors':doors,'mission':mission,'chatter':chatter}
if __name__=='__main__':
    json.dump(L,open(sys.argv[1],'w',encoding='utf8',newline='\n'),separators=(',',':'),ensure_ascii=False); print(len(K.S),'solids',len(K.M),'models',len(men),'men', 'rope',RAPPEL['h'],'top',TOP,'cairn',EX)
