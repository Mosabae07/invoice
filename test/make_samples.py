"""Draws the sample invoices. Every company, number and address here is invented."""
import json, random, os, sys, datetime as dt
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4, LETTER
from reportlab.lib.colors import HexColor
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SYM = {'MYR':'RM','GBP':'£','USD':'$','EUR':'€','SGD':'S$','SAR':'SAR ','AUD':'A$'}

def num(v, style='en'):
    s = f'{v:,.2f}'
    return s.translate(str.maketrans(',.', '.,')) if style == 'eu' else s
def d(iso, fmt):
    x = dt.date.fromisoformat(iso)
    return {'iso':iso,'dmy':x.strftime('%d/%m/%Y'),'mdy':x.strftime('%m/%d/%Y'),'dmony':x.strftime('%d %b %Y'),
            'long':x.strftime('%B %d, %Y').replace(' 0',' '),'dots':x.strftime('%d.%m.%Y'),'dash':x.strftime('%d-%b-%y')}[fmt]

def draw(path, v):
    """v holds the invoice's facts and its look."""
    W, H = v.get('page', A4); c = canvas.Canvas(path, pagesize=(W, H)); f = v.get('font','Helvetica'); fb = v.get('bold', f+'-Bold')
    col = HexColor(v.get('color', '#222222')); M = v.get('margin', 48); L = v['labels']; st = v.get('num','en'); sym = v.get('sym', SYM[v['cur']])
    mon = lambda x: (f"{num(x,st)} {sym}" if v.get('after') else f"{sym}{num(x,st)}") if v.get('money', True) else num(x, st)
    right_head = v.get('head') == 'right'; y = H - 60
    if v.get('band'):
        c.setFillColor(col); c.rect(0, H-96, W, 96, stroke=0, fill=1); c.setFillColor(HexColor('#ffffff'))
    else: c.setFillColor(col)
    c.setFont(fb, v.get('vsize', 19))
    (c.drawRightString(W-M, y, v['vendor']) if right_head else c.drawString(M, y, v['vendor']))
    c.setFont(fb, v.get('tsize', 24)); t = v.get('title', 'INVOICE')
    (c.drawString(M, y, t) if right_head else c.drawRightString(W-M, y, t))
    c.setFillColor(HexColor('#ffffff' if v.get('band') else '#444444')); c.setFont(f, 9); y -= 16
    for a in v['addr']:
        (c.drawRightString(W-M, y, a) if right_head else c.drawString(M, y, a)); y -= 12
    y = H - 140; c.setFillColor(HexColor('#111111')); top = y
    bx = M if not v.get('bill_right') else W/2 + 30; mx = W/2 + 30 if not v.get('bill_right') else M
    c.setFont(fb, 9); c.drawString(bx, y, L['bill']); c.setFont(f, 9.5)
    for i, a in enumerate(v['to']): c.drawString(bx, y-14-12*i, a)
    meta = [(L['no'], v['no']), (L['date'], d(v['date'], v['df']))]
    if v.get('due'): meta.append((L['due'], d(v['due'], v['df'])))
    if v.get('po'): meta.append((L['po'], v['po']))
    if v.get('taxid'): meta.append((L['taxid'], v['taxid']))
    style = v.get('meta', 'row')
    if style == 'grid':      # label above value, in columns
        gy = y - 78; step = (W-2*M)/len(meta)
        for i,(a,b) in enumerate(meta):
            c.setFont(fb, 8.5); c.drawString(M+i*step, gy, a); c.setFont(f, 10); c.drawString(M+i*step, gy-14, b)
        y = gy - 44
    else:
        for i,(a,b) in enumerate(meta):
            yy = top-14*i
            if style == 'inline': c.setFont(f, 9.5); c.drawString(mx, yy, f'{a}: {b}')
            else: c.setFont(fb, 9.5); c.drawString(mx, yy, a); c.setFont(f, 9.5); c.drawRightString(mx+205, yy, b)
        y = top - 100
    order = v.get('cols', ['desc','qty','price','amt']); w = W-2*M
    X = {'desc':M+6,'qty':M+w*.60,'price':M+w*.79,'amt':M+w-6}
    if order[0]=='qty': X['qty']=M+34; X['desc']=M+56
    def head(y):
        c.setFillColor(col); c.rect(M, y-6, w, 20, stroke=0, fill=1); c.setFillColor(HexColor('#ffffff')); c.setFont(fb, 9)
        for k in order: (c.drawString if k=='desc' else c.drawRightString)(X[k], y, L[k])
        c.setFillColor(HexColor('#111111')); return y-22
    y = head(y)
    for it in v['items']:
        if y < 90: c.showPage(); y = head(H-70)
        c.setFont(f, 9.5); lines = it[0].split('\n')
        c.drawString(X['desc'], y, lines[0])
        q = it[1]; c.drawRightString(X['qty'], y, f'{q:g}'); c.drawRightString(X['price'], y, num(it[2],st)); c.drawRightString(X['amt'], y, num(round(q*it[2],2),st))
        for ln in lines[1:]: y -= 11; c.setFont(f, 8.5); c.drawString(X['desc'], y, ln)
        c.setStrokeColor(HexColor('#dddddd')); c.line(M, y-6, W-M, y-6); y -= 20
    if y < 190: c.showPage(); y = H-80
    y -= 10; lx = M + w*(.55)
    rows = [(L['sub'], v['sub'])]
    if v.get('disc'): rows.append((L.get('disc','Discount'), -v['disc']))
    if v.get('ship'): rows.append((L.get('ship','Shipping'), v['ship']))
    if v.get('tax') is not None: rows.append((L['tax'], v['tax']))
    for a,b in rows:
        c.setFont(f, 10); c.drawString(lx, y, a); c.drawRightString(W-M-6, y, mon(b) if b>=0 else '-'+mon(-b)); y -= 17
    c.setFont(fb, 12); c.drawString(lx, y-4, L['total']); c.drawRightString(W-M-6, y-4, mon(v['total'])); y -= 40
    c.setFont(f, 8.5); c.setFillColor(HexColor('#555555'))
    for ln in v.get('foot', []): c.drawString(M, y, ln); y -= 12
    c.save()

def truth(v): return {k: v.get(k) for k in ['vendor','no','date','due','po','cur','sub','tax','total']} | {'items': len(v['items']), 'disc': v.get('disc') or 0, 'ship': v.get('ship') or 0}
def total(v, rate):
    v['sub'] = round(sum(round(q*p,2) for _,q,p in v['items']),2)
    v['tax'] = round((v['sub']-(v.get('disc') or 0))*rate,2) if rate is not None else None
    v['total'] = round(v['sub']-(v.get('disc') or 0)+(v.get('ship') or 0)+(v['tax'] or 0),2); return v
EN = dict(bill='Bill to',no='Invoice no.',date='Invoice date',due='Due date',po='PO number',taxid='Tax ID',desc='Description',qty='Qty',price='Unit price',amt='Amount',sub='Subtotal',tax='Tax',total='Total')
ME = ['Harbour & Pine Trading','Accounts Payable','18 Quayside Walk','accounts@harbourpine.example']

def demo():
    out = os.path.join(ROOT,'public','samples'); S = []
    a = total(dict(vendor='Kembara Packaging Sdn Bhd',addr=['Lot 14, Jalan Perusahaan 6','43300 Seri Kembangan, Selangor'],to=ME,no='KP-20418',date='2026-11-18',due='2026-12-18',po='HP-1107',taxid='B16-2208-32100417',cur='MYR',df='dmony',color='#0b5d63',labels=EN|dict(tax='SST 8%',total='Total due'),items=[('Corrugated box, 40 x 30 x 25 cm',600,1.85),('Kraft paper tape, 48 mm',72,4.2),('Printed label roll, 500 pcs',12,38.5)],foot=['Bank transfer to Kembara Packaging Sdn Bhd. Quote the invoice number.']),.08); S.append(('kembara-packaging.pdf',a))
    b = total(dict(vendor='Northgate Print Ltd',addr=['Unit 7, Millbrook Estate, Leeds LS9 0PX','VAT Reg No GB 418 2207 61'],to=ME,no='INV/2026/0931',date='2026-12-02',due='2027-01-01',cur='GBP',df='dmy',head='right',meta='inline',font='Times-Roman',bold='Times-Bold',color='#7a1f3d',labels=EN|dict(no='Invoice Number',date='Date',due='Payment due by',tax='VAT @ 20%',sub='Net total',total='Total payable',desc='Item',price='Price'),cols=['qty','desc','price','amt'],items=[('A5 leaflet, 170 gsm silk\nTwo sides, full colour',2500,.064),('Roller banner, 850 mm',4,58),('Delivery to site',1,18.5)]),.2); S.append(('northgate-print.pdf',b))
    e = total(dict(vendor='Lindqvist & Braun GmbH',addr=['Speicherstrasse 22, 20457 Hamburg','USt-IdNr. DE 311 884 207'],to=ME,no='2026-7741',date='2026-11-27',due='2026-12-27',cur='EUR',df='dots',num='eu',after=True,meta='grid',color='#1d3557',title='Invoice',labels=EN|dict(no='Invoice No',date='Date of issue',due='Due by',tax='VAT 19%',sub='Net amount',total='Grand total',amt='Total'),items=[('Oak display shelf, 120 cm',14,189.9),('Wall bracket, steel',28,12.45),('Freight Hamburg to Rotterdam',1,240)]),.19); S.append(('lindqvist-braun.pdf',e))
    u = total(dict(vendor='Copperline Studio LLC',addr=['2210 Alder Ave, Suite 4, Portland, OR 97205'],to=ME,no='CS-1186',date='2026-12-04',due='2026-12-19',cur='USD',df='long',page=LETTER,band=True,color='#24324a',disc=150,meta='row',bill_right=True,labels=EN|dict(bill='Billed to',no='Invoice #',date='Issued',due='Due',tax='Sales tax (0%)',sub='Subtotal',total='Amount due',desc='Service',qty='Hours',price='Rate'),items=[('Product photography, half day',4,140),('Retouching',9.5,65),('Usage licence, web only',1,220)]),0); S.append(('copperline-studio.pdf',u))
    w = total(dict(vendor='Tanjung Freight Services',addr=['Wisma Selat, 41000 Klang, Selangor'],to=ME,no='TFS-55210',date='2026-12-08',due='2026-12-22',po='HP-1121',cur='MYR',df='iso',color='#8a4b08',labels=EN|dict(no='Invoice No.',tax='SST (6%)',total='TOTAL',date='Date'),items=[('Port handling, 20 ft container',2,480),('Haulage Klang to Shah Alam',2,365),('Customs documentation',1,150)]),.06); w['total']=round(w['total']+90,2); w['wrong']=True; S.append(('tanjung-freight-wrong-total.pdf',w))
    S.append(('kembara-packaging-resent.pdf', dict(a, foot=['Second copy. Please disregard if already paid.'])))
    parts = ['Brass hinge, 75 mm','Drawer runner, 450 mm','Soft-close damper','Cabinet knob, matt black','Wood screw, 4 x 40 mm, box','Cam lock set','Shelf pin, 5 mm, pack','Corner brace, 50 mm','Piano hinge, 900 mm','Magnetic catch']
    m = total(dict(vendor='Ironbridge Fixings Pty Ltd',addr=['88 Foundry Road, Geelong VIC 3220','ABN 61 204 883 517'],to=ME,no='IF009427',date='2026-11-30',due='2027-01-14',po='HP-1098',cur='AUD',df='dash',color='#333333',title='TAX INVOICE',ship=45,labels=EN|dict(tax='GST',ship='Freight',total='Total AUD',sub='Sub total',price='Unit',qty='Quantity'),items=[(f'{parts[i%10]}, batch {i//10+1}',(i*7)%23+2,round(1.1+(i*3.37)%19,2)) for i in range(34)]),None); m['tax']=round((m['sub']+45)*.1,2); m['total']=round(m['sub']+45+m['tax'],2); S.append(('ironbridge-fixings-two-pages.pdf',m))
    s = total(dict(vendor='Mawar Cleaning Services',addr=['12 Jalan Kenari, 47100 Puchong'],to=ME,no='MCS-0388',date='2026-12-10',due='2026-12-24',cur='MYR',df='dmony',color='#333333',labels=EN|dict(tax='SST 8%'),items=[('Office deep clean, November',1,650),('Carpet shampoo, per room',3,95)]),.08); S.append(('mawar-cleaning-scan.pdf',s))
    T = {}
    for n,v in S: draw(os.path.join(out,n),v); T[n]=truth(v)|({'wrong':True} if v.get('wrong') else {})
    # turn the last one into a slightly crooked, noisy scan with no text layer
    import pypdfium2 as pdfium
    from PIL import Image, ImageFilter
    p = os.path.join(out,'mawar-cleaning-scan.pdf'); im = pdfium.PdfDocument(p)[0].render(scale=2.3).to_pil().convert('L')
    im = im.rotate(.5, fillcolor=250, expand=False, resample=Image.BICUBIC).filter(ImageFilter.GaussianBlur(.6)); random.seed(4)
    noise = Image.effect_noise(im.size, 14); im = Image.blend(im, noise, .07).convert('L'); im.save(p, 'PDF', resolution=165.6, quality=70)
    json.dump(T, open(os.path.join(ROOT,'test','samples.json'),'w'), indent=1)

def holdout(n=60):
    R = random.Random(77); T = {}; out = os.path.join(ROOT,'test','set')
    A=['Alder','Beacon','Cinder','Dovetail','Eastmere','Foxglove','Granite','Hollis','Indigo','Juniper','Keystone','Larkspur']; B=['Supplies','Logistics','Design','Foods','Electrical','Media','Consulting','Textiles','Motors','Garden Centre']; Z=['Ltd','Sdn Bhd','LLC','Inc','GmbH','Pte Ltd','','','Co']
    G=['Cable tray','Site visit','Coffee beans, 1 kg','Monthly retainer','LED panel 60 x 60','Cotton twill, metre','Brake pad set','Potting mix 25 L','Hosting, 12 months','Workshop, 2 days','Safety gloves','Translation, per page']
    for i in range(n):
        cur = R.choice(list(SYM)); eu = cur=='EUR' and R.random()<.7; day = dt.date(2026,1,1)+dt.timedelta(R.randrange(340)); us = cur=='USD'
        lab = dict(bill=R.choice(['Bill to','Billed to','Customer','Invoice to','Sold to','BILL TO:']),no=R.choice(['Invoice no.','Invoice #','Invoice number','Inv No','INVOICE NO:','Invoice ID','Tax invoice no.','Document no.','Reference']),
          date=R.choice(['Invoice date','Date','Date of issue','Issue date','Issued on','Date issued:','Tax point']),due=R.choice(['Due date','Payment due','Due','Pay by','Due on','Payment due date']),po=R.choice(['PO number','P.O. No.','Purchase order','Your PO','Order ref']),taxid='Tax ID',
          desc=R.choice(['Description','Item','Product','Details','Service']),qty=R.choice(['Qty','Quantity','Units','Hrs']),price=R.choice(['Unit price','Price','Rate','Unit cost']),amt=R.choice(['Amount','Total','Line total','Net']),
          sub=R.choice(['Subtotal','Sub-total','Net total','Total excl. tax','Net amount','Total before tax']),tax=R.choice(['VAT 20%','GST (10%)','Tax','Sales tax 7.5%','VAT','SST @ 8%','Tax (6%)']),total=R.choice(['Total','Grand total','Total due','Amount due','Balance due','TOTAL PAYABLE','Invoice total','Total incl. tax','Amount payable']))
        num_ = R.choice(['{}-{}','INV{1}','{1}','INV/2026/{1}','{0}{1}','#{1}']).format(''.join(R.choices('ABCDEFGHJKLMNPRST',k=2)), R.randrange(1000,99999))
        v = dict(vendor=' '.join(filter(None,[R.choice(A),R.choice(B),R.choice(Z)])),addr=[f'{R.randrange(1,200)} {R.choice(["High Street","Mill Lane","Jalan Ampang","Harbour Road"])}',R.choice(['Tel 555 0142','hello@example.com','VAT No. GB 220 118 04'])],to=[R.choice(['Harbour & Pine Trading','Oakfield Retail Group Ltd','Selasih Holdings Sdn Bhd'])]+ME[1:3],no=num_,date=day.isoformat(),due=(day+dt.timedelta(R.choice([7,14,30,45]))).isoformat() if R.random()<.85 else None,po=f'PO-{R.randrange(100,9999)}' if R.random()<.4 else None,taxid='C'+str(R.randrange(10**8,10**9)) if R.random()<.3 else None,cur=cur,
          df=R.choice(['iso','long','dmony','mdy'] if us else ['iso','dmy','dmony','long','dots','dash']),num='eu' if eu else 'en',after=eu and R.random()<.6,sym=R.choice([SYM[cur],cur+' ']) if not eu else '€',meta=R.choice(['row','grid','inline']),head=R.choice(['left','right']),bill_right=R.random()<.4,band=R.random()<.25,font=R.choice(['Helvetica','Times-Roman','Courier']),color=R.choice(['#333333','#0b1f4b','#2a6f4f','#7a1f3d']),title=R.choice(['INVOICE','Invoice','TAX INVOICE','Tax Invoice']),vsize=R.choice([13,16,20]),tsize=R.choice([14,20,28]),
          cols=R.choice([['desc','qty','price','amt'],['qty','desc','price','amt']]),labels=lab,disc=R.choice([0,0,0,25]),ship=R.choice([0,0,12.5]),items=[(R.choice(G)+R.choice(['','','\nBatch '+str(R.randrange(9))]),R.choice([1,2,3,5,12,1.5,40]),round(R.uniform(3,900),2)) for _ in range(R.choice([1,2,3,5,8,26]))],foot=R.sample(['Thank you for your business.','Late payments attract interest at 2% per month.','Total liability is limited to the invoice amount.','Payment within 30 days of the date above.'],2))
        v['bold']={'Helvetica':'Helvetica-Bold','Times-Roman':'Times-Bold','Courier':'Courier-Bold'}[v['font']]
        total(v, R.choice([.2,.1,.08,.06,.075])); p=f'h{i:02d}.pdf'; draw(os.path.join(out,p),v); T[p]=truth(v)
    json.dump(T, open(os.path.join(ROOT,'test','set.json'),'w'), indent=1)
demo(); holdout()
