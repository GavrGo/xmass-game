# Сводит сгенерированные позы бабки (512×512, гладкие) к пиксельной плотности спрайта Babka.png:
# общий масштаб по высоте тела в кадрах шага (62 px, как у исходника), жёсткие края, общая палитра 48 цветов,
# каждый кадр — холст 112×112, центр корпуса в точке (56, 60). Результат — public/assets/babka/babka-*.png.
# Запуск из корня проекта: python3 design/babka-poses/pixelize.py (нужны pillow и numpy).
import numpy as np
from PIL import Image
D="design/babka-poses/"
OUT="public/assets/babka/"
names=['walk-1','walk-2','walk-3','walk-4','hit','fallen','getup','berserk-1','berserk-2']
ims={n:Image.open(D+f"babka-{n}.png").convert("RGBA") for n in names}
def bbox(im):
  a=np.array(im)[:,:,3]>40; ys,xs=np.nonzero(a); return xs.min(),ys.min(),xs.max(),ys.max()
hs=[bbox(ims[n])[3]-bbox(ims[n])[1]+1 for n in names[:4]]
s=62/np.mean(hs); print("scale",s)
CW,CH=112,112  # общий холст
AX,AY=56,60
def torso(a):
  al=a[:,:,3]>128; ys,xs=np.nonzero(al); y0,y1=ys.min(),ys.max(); h=y1-y0
  band=al[y0+int(h*.2):y0+int(h*.55)]; by,bx=np.nonzero(band); return bx.mean(), by.mean()+y0+int(h*.2)
small={}
for n in names:
  im=ims[n]; w=round(im.width*s); h=round(im.height*s)
  sm=im.convert("RGBa").resize((w,h),Image.LANCZOS).convert("RGBA")
  a=np.array(sm); a[:,:,3]=np.where(a[:,:,3]>110,255,0); small[n]=a
# shared palette from all frames
allpx=np.concatenate([small[n][small[n][:,:,3]>0][:,:3] for n in names])
pimg=Image.fromarray(allpx.reshape(1,-1,3).astype(np.uint8)).quantize(48,method=Image.Quantize.MEDIANCUT)
info={}
for n in names:
  a=small[n]; rgb=Image.fromarray(a[:,:,:3]).quantize(palette=pimg,dither=Image.Dither.NONE).convert("RGB")
  q=np.dstack([np.array(rgb),a[:,:,3]])
  tx,ty=torso(q)
  if n=='fallen':  # лежит: опора — центр фигуры
    al=q[:,:,3]>0; ys,xs=np.nonzero(al); tx,ty=xs.mean(),ys.mean()
  can=Image.new("RGBA",(CW,CH),(0,0,0,0))
  can.alpha_composite(Image.fromarray(q.astype(np.uint8)),(int(round(AX-tx)),int(round(AY-ty))))
  ca=np.array(can); ys,xs=np.nonzero(ca[:,:,3]); info[n]=(xs.min(),ys.min(),xs.max(),ys.max())
  can.save(OUT+f"babka-{n}.png")
print(info)
