"""Shared pieces for the level generators: walls with openings, huts, furniture, trucks, wire and yard cover."""
import math

class Kit:
    def __init__(self): self.S=[]; self.M=[]; self.covers=[]
    def box(self,x,y,z,w,h,d,m,r=0,rx=0,rz=0,note=None,**more):
        o={'s':'box','p':[round(x,3),round(y,3),round(z,3)],'d':[round(w,3),round(h,3),round(d,3)],'m':m}
        if r:o['r']=round(r,2)
        if rx:o['rx']=rx
        if rz:o['rz']=rz
        if note:o['note']=note
        o.update(more); self.S.append(o); return o
    def cyl(self,x,y,z,d,h,m,note=None,**more):
        o={'s':'cyl','p':[round(x,3),round(y,3),round(z,3)],'d':[d,h],'m':m}
        if note:o['note']=note
        o.update(more); self.S.append(o); return o
    def put(self,m,x,z,y=0,r=0,s=None): self.M.append({'m':m,'p':[round(x,3),round(y,3),round(z,3)],**({'r':round(r,2)} if r else {}),**({'s':s} if s else {})})
    def wall(self,axis,at,a,b,h,m,holes=(),y=0,t=.2,**more):
        """A wall along x (at z) or along z (at x), with holes (from, to, sill, head)."""
        def seg(u,v,y0,y1):
            if v-u<.02 or y1-y0<.02: return
            c=(u+v)/2
            if axis=='x': self.box(c,y+y0,at,v-u,y1-y0,t,m,**more)
            else: self.box(at,y+y0,c,t,y1-y0,v-u,m,**more)
        p=a
        for u,v,s,e in sorted(holes):
            seg(p,u,0,h); seg(u,v,0,s); seg(u,v,e,h); p=v
        seg(p,b,0,h)
DOOR=lambda c:(c-.55,c+.55,0,2.15)
WIN=lambda c,w=1.1:(c-w/2,c+w/2,1.05,1.95)

class Ground:
    """The same ground the game builds, so things can be placed on it. Mirrors src/world/terrain.ts; a test compares the two."""
    def __init__(self,spec): self.s=spec
    @staticmethod
    def st(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
    def hash(self,ix,iz):
        u=lambda v:v&0xffffffff
        h=u(ix*374761393)^u(iz*668265263)^u(self.s['seed']*1442695041); h=u((h^(h>>13))*1274126177); return (h^(h>>16))/4294967296
    def noise(self,x,z):
        ix,iz=math.floor(x),math.floor(z); fx,fz=self.st(0,1,x-ix),self.st(0,1,z-iz); a,b,c,d=self.hash(ix,iz),self.hash(ix+1,iz),self.hash(ix,iz+1),self.hash(ix+1,iz+1)
        return a+(b-a)*fx+(c-a)*fz+(a-b-c+d)*fx*fz
    def pull(self,q,x,z,h):
        if 'r' in q:
            f=q['fade'] if isinstance(q['fade'],list) else [q['fade']]*4; r=q['r']; d=math.hypot(max((r[0]-x)/f[0],0,(x-r[2])/f[2]),max((r[1]-z)/f[1],0,(z-r[3])/f[3]))
            return h if d>=1 else h+(q['y']-h)*(1-self.st(0,1,d))
        best,y=1e9,0
        for a,b in zip(q['p'],q['p'][1:]):
            dx,dz=b[0]-a[0],b[2]-a[2]; t=min(1,max(0,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz))); d=math.hypot(x-a[0]-dx*t,z-a[2]-dz*t)
            if d<best: best,y=d,a[1]+(b[1]-a[1])*t
        return h if best>=q['w']+q['fade'] else h+(y-h)*(1-self.st(0,q['fade'],best-q['w']))
    def height(self,x,z):
        s=self.s; n=self.noise(x/46,z/46)*.62+self.noise(x/17+9,z/17)*.28+self.noise(x/6,z/6+5)*.1; h=(n-.32)*s['roll']
        assert not s['flats'] and not s['mounds'],'only shaped ground is mirrored here'
        for q in s['shape']: h=self.pull(q,x,z,h)
        return h # the rim lies outside everything that is placed
