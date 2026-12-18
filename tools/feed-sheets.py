from PIL import Image, ImageDraw, ImageFont
import os, sys
out=sys.argv[1]
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',15)
for pk in [0,3,5]:
  cells=[]
  for nl in [0,1,2,3,5]:
    for mn in [0,1,2,3]:
      if nl+pk+mn==0: cells.append(None); continue
      im=Image.open(f'tools/out/feed-{nl}-{pk}-{mn}.png').convert('RGB'); im=im.resize((380,round(im.height*380/im.width)))
      cells.append((im,f'{nl} loaves, {mn} minis'))
  h=max(c[0].height for c in cells if c)+24
  o=Image.new('RGB',(4*390,5*h+40),'white'); d=ImageDraw.Draw(o)
  d.text((8,8),{0:'NO PACKS',3:'3 PACKS (boxes, no bag)',5:'5 PACKS (boxes + bag)'}[pk]+'   rows: 0,1,2,3,5 loaves   columns: 0,1,2,3 minis',fill='black',font=f)
  for i,c in enumerate(cells):
    x=(i%4)*390; y=40+(i//4)*h
    if c: o.paste(c[0],(x,y+22)); d.text((x+4,y+2),c[1],fill=(180,0,0),font=f)
  o.save(f'{out}/feed-{pk}-packs.png')
