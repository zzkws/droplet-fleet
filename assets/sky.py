import os,json,random
from PIL import Image,ImageDraw
import numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))
random.seed(26);np.random.seed(26)
def grid(w):
 global W,H,x,y
 W=w;H=w//2
 y,x=np.mgrid[:H,:W].astype('f')/W
def noise(a,b,p=.78):
 out=0
 for i in range(a,b):
  q=np.random.randn(2**i,2**(i+1)).astype('f');q[:,-1]=q[:,0]
  out+=np.array(Image.fromarray(q).resize((W,H),Image.Resampling.BICUBIC))*p**(i-a)
 return out
def rgb(*args):return np.stack(args,-1)
def save(a):return Image.fromarray(np.clip(a,0,255).astype('uint8'))
grid(4096)
g=noise(3,11,.79);f=noise(5,11,.82)
d=y-.25+.087*np.sin(x*2*np.pi+.22)+.009*g
B=np.exp(-abs(d)*39);A=np.exp(-abs(d)*14)
v=A*(.32+.15*g)+B*np.maximum(0,.56+.19*f)**2
warm=np.clip(.5+.37*noise(2,5),0,1)
cloud=rgb(3+v*(25+85*warm),6+v*(65+18*warm),15+v*(132-38*warm))+np.maximum(0,f[...,None]*5)*B[...,None]
im=save(cloud);draw=ImageDraw.Draw(im)
for i in range(49000):
 u=random.randrange(W);t=random.randrange(H)
 if i>24000 and random.random()>A[t,u]*.7:continue
 k=int(random.random()**4*190+31)
 draw.point((u,t),(k,k,min(255,k+22)))
 if k>212 and i%5==0:
  for j in [-1,1]:draw.point((u+j,t),(72,92,126));draw.point((u,t+j),(72,92,126))
im.save('galaxy.jpg',quality=96)
grid(2048)
mask=Image.new('L',(W,H));draw=ImageDraw.Draw(mask)
for feat in json.load(open('land.json'))['features']:
 geo=feat['geometry']
 for poly in (geo['coordinates'] if geo['type']=='MultiPolygon' else [geo['coordinates']]):
  draw.polygon([((180+a)*W/360,(90-b)*H/180) for a,b in poly[0]],255)
land=np.array(mask)/255.
f=noise(5,11);m=noise(3,10)
a=np.clip(land+f*.05,0,1)
ocean=rgb(6+f*2,44+f*5,87+f*7)
soil=rgb(88+m*15,99+m*11,90+m*7)
cloud=np.clip((noise(4,11,.93)+.36*f-.65)*.34,0,1)
save(ocean*(1-a[...,None])+soil*a[...,None]+cloud[...,None]*179).save('earth.jpg',quality=93)
grid(2048)
D=y-.285+.05*np.cos(x*12.566)
light=np.exp(-abs(D)*23)*170+np.exp(-abs(D)*500)*240+np.exp(-abs(y-.105)*42)*240+np.exp(-abs(y-.413)*45)*126
silver=rgb(light*.86,light*.96,light*1.12)+np.array(im.resize((W,H)))*1.5
save(silver).save('silver.jpg',quality=96)
