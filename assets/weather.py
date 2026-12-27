"""程序云场与示意性夜间灯光。只使用陆地多边形，灯光不表示真实人口。"""
import os,json
import numpy as np
from PIL import Image,ImageDraw
os.chdir(os.path.dirname(os.path.abspath(__file__)))
np.random.seed(328)
W,H=3072,1536
y,x=np.mgrid[:H,:W].astype('f')/W
def noise(lo,hi,m=.77):
 a=0
 for k in range(lo,hi):
  q=np.random.randn(2**k,2**(k+1)).astype('f');q[:,-1]=q[:,0]
  a=a+np.array(Image.fromarray(q).resize((W,H),Image.Resampling.BICUBIC))*m**(k-lo)
 return a
u=x+.021*np.sin(y*69+.85*np.sin(37*x))+.007*noise(3,9,.64)
v=y+.019*np.sin(x*6.283*5+y*34)+.004*noise(4,9,.7)
for a,b,k in [(.307,.19,2.9),(.825,.224,4),(.643,.33,-4.2),(.052,.32,3.6),(.42,.158,4.2)]:
 dx=x-a;dy=y-b;radius=np.hypot(dx,dy)
 t=k*np.exp(-radius**2/.0011)
 u+=np.cos(t)*dx-np.sin(t)*dy-dx;v+=np.sin(t)*dx+np.cos(t)*dy-dy
X=(u*W).astype(int)%W;Y=np.clip((v*W).astype(int),0,H-1)
field=noise(3,11,.87)[Y,X]+.32*noise(6,11)+.58*np.cos(90*y)
cloud=np.clip((field-.26)*.36,0,.93)
mask=Image.new('L',(W,H));draw=ImageDraw.Draw(mask)
for feat in json.load(open('land.json'))['features']:
 geo=feat['geometry']
 for poly in (geo['coordinates'] if geo['type']=='MultiPolygon' else [geo['coordinates']]):
  draw.polygon([((180+a)*W/360,(90-b)*H/180) for a,b in poly[0]],255)
land=np.array(mask)/255
lights=np.clip(noise(5,11,.91)-1.1,0,1)*land*np.exp(-((y-.2)/.105)**4)*np.random.rand(H,W)**4
Image.fromarray(np.uint8(np.dstack([cloud,lights,land])*255)).save('weather.png',optimize=True)
