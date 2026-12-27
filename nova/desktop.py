"""Use the owner's private Linux display for explicit, signed-in ChatGPT actions only."""
import base64
import ctypes as C
import dbus
import fcntl
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import time
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
PROFILE = ROOT / 'google-chrome' / 'session-v1'
os.environ.update(DISPLAY=':94', XAUTHORITY=str(PROFILE.parent / 'Xauthority'))
CHECK = 'Open Chrome and check sign-in, verification and the ChatGPT message box.'
class NotReady(Exception):
    pass

def require(ok, message=CHECK):
    if not ok:
        raise NotReady(message)

def obj(p):
    return bus.get_object(str(p[0]), str(p[1]), introspect=False)

def iface(p, name='Accessible'):
    return dbus.Interface(obj(p), 'org.a11y.atspi.' + name)

def prop(p, key, name='Accessible'):
    return dbus.Interface(obj(p), 'org.freedesktop.DBus.Properties').Get('org.a11y.atspi.' + name, key)

def children(p):
    return iface(p).GetChildren()

def role(p):
    return str(iface(p).GetRoleName())

def name(p):
    return str(prop(p, 'Name')).strip()

def signed_app():
    global bus
    address = dbus.SessionBus().get_object('org.a11y.Bus','/org/a11y/bus').GetAddress(dbus_interface='org.a11y.Bus')
    bus = dbus.bus.BusConnection(str(address))
    root = ('org.a11y.atspi.Registry', '/org/a11y/atspi/accessible/root')
    manager = bus.get_object('org.freedesktop.DBus','/org/freedesktop/DBus')
    for app in children(root):
        pid = manager.GetConnectionUnixProcessID(str(app[0]), dbus_interface='org.freedesktop.DBus')
        proc = Path('/proc') / str(pid)
        if (proc/'exe').resolve() != Path('/opt/google/chrome/chrome'):
            continue
        args = (proc/'cmdline').read_bytes().replace(b'\0', b' ').split()
        if os.fsencode('--user-data-dir=' + str(PROFILE)) in args:
            return app
    raise NotReady(CHECK)

def documents(p, level=0):
    if level > 16:
        return
    if role(p).startswith('document'):
        yield p
        return
    for c in children(p):
        yield from documents(c, level+1)

def location(doc):
    meta = iface(doc, 'Document').GetAttributes()
    url = urlsplit(str(meta.get('URI','')))
    require(url.scheme == 'https' and url.netloc == 'chatgpt.com' and
            (url.path == '/' or url.path.startswith(('/c/', '/g/'))) and
            'just a moment' not in str(meta.get('Title','')).lower())
    return url.path

def document(app):
    require(len(children(app)) == 1, 'Open Chrome and close any extra windows first.')
    docs = list(documents(app))
    require(len(docs) == 1)
    location(docs[0])
    return docs[0]

def walk(p, skip=(), depth=0):
    if depth > 70:
        return
    r = role(p)
    if r in skip:
        return
    yield p, r
    if r in ('button','link','toggle button','entry','static','image','heading','paragraph','article'):
        return
    for c in children(p):
        yield from walk(c, skip, depth+1)

def controls(doc):
    result = {}
    for p, r in walk(doc, ('list item','list','table','document frame')):
        if r in ('dialog','alert dialog','password text','embedded'):
            raise NotReady(CHECK)
        if r == 'button':
            label = name(p).lower()
            if label in ('log in','sign up','sign in','sign up for free'):
                raise NotReady(CHECK)
            if label.startswith(('open profile', 'open account menu', 'profile menu')):
                result['signed'] = True
            if label == 'new chat':
                result['new'] = p
        if r == 'landmark' and iface(p).GetAttributes().get('tag') == 'main':
            result['main'] = p
        if r == 'form':
            result['form'] = p
    require(result.get('signed') and 'main' in result and 'form' in result)
    return result

def composer(form):
    entries = [p for p,r in walk(form) if r == 'entry']
    require(len(entries)==1)
    entry = entries[0]
    attrs = iface(entry).GetAttributes()
    require(attrs.get('tag') == 'div' and 'ProseMirror' in attrs.get('class','').split()
            and attrs.get('xml-roles') == 'textbox' and int(iface(entry).GetState()[0]) & (1<<7))
    return entry

def norm(s):
    return ' '.join(unicodedata.normalize('NFC', str(s)).replace('\ufffc','').replace('\u200b','').split())

def entry_text(p):
    return norm(' '.join(str(iface(c,'Text').GetText(0,-1)) for c in children(p)) or
                str(iface(p,'Text').GetText(0,-1)))

def press(p):
    a = iface(p, 'Action')
    require(str(a.GetName(0)) in ('press','click','activate') and a.DoAction(0))

def paste(entry, doc, text, image=None):
    require(not entry_text(entry), 'Finish or clear the existing draft in Chrome first.')
    require(iface(entry,'Component').GrabFocus())
    time.sleep(.12)
    # Confined to this private X display. Never request or read a client clipboard.
    x = C.CDLL('libX11.so.6')
    xt = C.CDLL('libXtst.so.6')
    x.XOpenDisplay.restype = C.c_void_p
    display = C.c_void_p(x.XOpenDisplay(None))
    require(display)
    target = ['-target','image/png'] if image else []
    clip = subprocess.Popen([str(ROOT/'tools/usr/bin/xclip'), '-selection','clipboard','-quiet','-in',*target],
                            stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        clip.stdin.write(image if image else text.encode('utf8'))
        clip.stdin.close()
        time.sleep(.18)
        location(doc)
        require(clip.poll() is None and int(iface(entry).GetState()[0]) & (1<<12) and not entry_text(entry))
        ctrl = x.XKeysymToKeycode(display,0xffe3)
        v = x.XKeysymToKeycode(display,ord('v'))
        require(ctrl and v)
        for key, down in [(ctrl,1),(v,1),(v,0),(ctrl,0)]:
            xt.XTestFakeKeyEvent(display,key,down,C.c_ulong(0))
        x.XFlush(display)
        if image:
            time.sleep(1.0)
            return
        for _ in range(30):
            time.sleep(.1)
            if entry_text(entry) == norm(text):
                return
        raise NotReady('Could not verify the draft in Chrome. Check it there before sending.')
    finally:
        x.XCloseDisplay(display)
        clip.terminate()
        clip.wait(timeout=2)

def files(form):
    return [p for p,r in walk(form) if r=='button' and name(p).lower().startswith(('remove ', 'delete file'))]

def send_control(form):
    for p,r in walk(form):
        if r=='button' and name(p).lower() in ('send','send message','send prompt'):
            if int(iface(p).GetState()[0]) & (1<<8):
                return p

def attached(form):
    items = files(form)
    return (len(items)==1 and name(items[0]).lower().startswith('remove image.') and
            not any(r=='progress bar' for _,r in walk(form)))

def add_image(app,doc,form,entry,data):
    prefix='data:image/png;base64,'
    require(isinstance(data,str) and data.startswith(prefix) and len(data)<16000000)
    image=base64.b64decode(data[len(prefix):],validate=True)
    require(image.startswith(b'\x89PNG\r\n\x1a\n') and len(image)<=11*1024*1024)
    paste(entry,doc,'',image)
    deadline = time.monotonic()+35
    while time.monotonic()<deadline:
        require(document(app)==doc)
        if attached(form) and send_control(form):
            time.sleep(.4)
            if attached(form) and send_control(form):
                return
        if not files(form):
            break
        time.sleep(.4)
    raise NotReady('ChatGPT did not accept the image. Check upload limits in Chrome. Nothing was sent to another provider.')

def markers(main):
    turns = []
    for p,r in walk(main, ('header','form','list','table','button','toggle button')):
        if r == 'heading' and iface(p).GetAttributes().get('tag') == 'h4':
            author = name(p).lower().rstrip(':')
            if author in ('you said','chatgpt said'):
                turns.append((author,p))
    return turns

def turn_text(marker, want_copy=False):
    parent = prop(marker,'Parent')
    siblings = children(parent)
    items = siblings[siblings.index(marker)+1:]
    content = []
    complete = False
    def extract(node, level=0):
        if level>50:
            return ''
        r = role(node)
        if r in ('button','toggle button','image','entry','form'):
            return ''
        if r == 'static':
            return name_raw(node)
        text = ''.join(extract(child,level+1) for child in children(node))
        if r in ('paragraph','heading','list item','section','table row'):
            return text.rstrip() + '\n'
        return text
    def name_raw(node):
        return str(prop(node, 'Name'))
    for node in items:
        r = role(node)
        if r == 'heading' and iface(node).GetAttributes().get('tag') == 'h4':
            break
        if r == 'button':
            if name(node).lower() in ('copy','copy response','copy message'):
                complete = True
                break
            # ChatGPT puts a clickable image thumbnail before the caption.
            continue
        content.append(extract(node))
    if want_copy and not complete:
        return ''
    return ''.join(content).strip()

def response(main, before, text, image=False):
    turns = markers(main)
    if len(turns) < before+2 or [x[0] for x in turns[-2:]] != ['you said','chatgpt said']:
        return ''
    sent = norm(turn_text(turns[-2][1]))
    if image:
        marker=turns[-2][1]
        siblings=children(prop(marker,'Parent'))
        first=siblings[siblings.index(marker)+1]
        if role(first)!='button' or not any(role(c)=='image' for c in children(first)):
            return ''
    if sent != norm(text):
        return ''
    return turn_text(turns[-1][1], True)

def wait_reply(app, previous, before, text, image=False):
    deadline = time.monotonic()+100
    while time.monotonic()<deadline:
        time.sleep(.65)
        try:
            doc = document(app)
            path = location(doc)
            require(previous=='/' or previous==path)
            main = next((p for p,r in walk(doc, ('list','table','form','header')) if r=='landmark'
                         and iface(p).GetAttributes().get('tag')=='main'),None)
            if main:
                reply = response(main,before,text,image)
                if reply:
                    return {'reply':reply,'path':location(doc)}
        except dbus.DBusException:
            continue
    raise NotReady('Open Chrome to check the reply. Your message may already have been sent.')

CHAT_PATH = re.compile(r'/(?:g/[\w-]+/)?c/[A-Za-z0-9_-]{6,120}/?')
MOVED = 'The active ChatGPT conversation changed. Select the chat again before sending.'

def chat_link(p):
    uri = urlsplit(str(iface(p,'Hyperlink').GetURI(0)))
    if uri.scheme=='https' and uri.netloc=='chatgpt.com' and CHAT_PATH.fullmatch(uri.path):
        return uri.path.rstrip('/')

def sidebar(doc):
    nav = next((p for p,r in walk(doc,('form','table','list'))
                if r=='landmark' and iface(p).GetAttributes().get('tag')=='nav'),None)
    require(nav, 'Chat history is unavailable. Check the connection and refresh the sidebar.')
    result = {}
    pinned = False
    for p,r in walk(nav):
        if r=='heading':
            pinned = name(p).casefold() == 'pinned'
        if r!='link':
            continue
        path=chat_link(p)
        if path and path not in result:
            result[path] = (p, {'path':path,'title':norm(name(p))[:250] or 'Untitled chat','pinned':pinned})
    return result

def list_chats(doc, more=False):
    rows=sidebar(doc)
    end=False
    if more:
        for _ in range(3):
            if not rows:
                end=True
                break
            last=rows[next(reversed(rows))][0]
            iface(last,'Component').ScrollTo(dbus.UInt32(0))
            for delay in (.45,.8,1.1):
                time.sleep(delay)
                batch=sidebar(doc)
                if batch.keys()-rows.keys():
                    rows=batch
                    break
            else:
                end=True
                break
    return {'chats':[entry for _,entry in rows.values()],'activePath':location(doc),'end':end}

def check_target(doc, expected):
    if expected is not None:
        require(isinstance(expected,str) and (expected=='/' or CHAT_PATH.fullmatch(expected))
                and location(doc)==expected, MOVED)

def conversation(main,path,title,offset=0):
    found=markers(main)
    require(found,'This chat has no readable messages yet. Select it again to retry.')
    require(isinstance(offset,int) and 0<=offset<len(found), 'Refresh this chat before loading more.')
    end=len(found)-offset
    output=[]
    size=0
    for who,marker in reversed(found[max(0,end-40):end]):
        text=turn_text(marker)
        if size+len(text)>140000 and output:
            break
        if not text:
            text='[Attachment or non-text message]'
        if len(text)>140000:
            text=text[:140000]+'… [Message shortened]'
        output.append({'role':'user' if who=='you said' else 'assistant','content':text})
        size+=len(text)
    return {'path':path,'title':title,'turns':output[::-1],'earlier':end-len(output),'total':len(found)}

def open_chat(app,doc,ui,path,offset=0):
    require(isinstance(path,str) and CHAT_PATH.fullmatch(path), 'Invalid conversation.')
    rows=sidebar(doc)
    require(path in rows,'This conversation is no longer listed. Refresh the sidebar.')
    link,meta=rows[path]
    previous=location(doc)
    if previous!=path:
        require(not offset,MOVED)
        require(not files(ui['form']) and not entry_text(composer(ui['form'])),
                'Finish or clear the existing ChatGPT draft first.')
        require(not any(r=='button' and name(p).lower().startswith('stop') for p,r in walk(ui['form'])),
                'Wait for the current reply before switching chats.')
        old_markers = {p[1] for _,p in markers(ui['main'])}
        action=iface(link,'Action')
        require(chat_link(link)==path and str(action.GetName(0)) in ('jump','press','click','activate'))
        require(action.DoAction(0),'Could not open this conversation. Refresh the sidebar and try again.')
    else:
        old_markers=set()
    deadline=time.monotonic()+23
    while time.monotonic()<deadline:
        try:
            cur=document(app)
            if location(cur)==path:
                active=controls(cur)
                found=markers(active['main'])
                if found and not any(p[1] in old_markers for _,p in found):
                    if previous!=path:
                        time.sleep(.2)
                    check_target(cur,path)
                    result=conversation(active['main'],path,meta['title'],offset)
                    check_target(document(app),path)
                    return result
        except (dbus.DBusException,NotReady):
            pass
        time.sleep(.3)
    raise NotReady('ChatGPT could not load this conversation. Refresh and select it again.')

def run(q):
    app = signed_app()
    doc = document(app)
    for _ in range(15):
        if children(doc):
            break
        time.sleep(.1)
    ui = controls(doc)
    if q.get('op')=='chats':
        return list_chats(doc,q.get('more') is True)
    if q.get('op')=='open':
        return open_chat(app,doc,ui,q.get('path'),q.get('offset',0))
    e = composer(ui['form'])
    require(not files(ui['form']), 'Finish or remove the existing attachment in Chrome first.')
    require(not entry_text(e), 'Finish or clear the existing draft in Chrome first.')
    if q.get('op') == 'check':
        return {'ready': True, 'new':location(doc)=='/'}
    if q.get('op') == 'new':
        require(not any(r=='button' and name(p).lower().startswith('stop') for p,r in walk(ui['form'])),
                'Wait for the current answer before starting another chat.')
        require('new' in ui)
        press(ui['new'])
        for _ in range(20):
            time.sleep(.2)
            if location(document(app))=='/':
                return {'ready':True}
        raise NotReady(CHECK)
    text = q.get('text','')
    image=q.get('image')
    require(q.get('op')=='send' and isinstance(text,str) and (text.strip() or image) and len(text)<=60000 and '\0' not in text)
    check_target(doc,q.get('path'))
    before = len(markers(ui['main']))
    previous = location(doc)
    require(not any(r=='button' and name(p).lower().startswith('stop') for p,r in walk(ui['form'])),
            'Wait for the current answer in Chrome.')
    form=ui['form']
    if image:
        add_image(app,doc,form,e,image)
    if text:
        paste(e, doc, text)
    for _ in range(12):
        submit = send_control(form)
        if submit:
            require(document(app)==doc and entry_text(e)==norm(text))
            if image:
                require(attached(form), 'ChatGPT could not keep the image attached. Check Chrome before retrying.')
            else:
                require(not files(form))
            check_target(doc,q.get('path'))
            press(submit)
            try:
                return wait_reply(app, previous, before, text, bool(image))
            except Exception:
                return {'error':'Message submitted. Open Chrome to check the answer before retrying.', 'submitted':True}
        time.sleep(.12)
    raise NotReady('Open Chrome to check the draft and Send button.')

if __name__ == '__main__':
    try:
        with open(PROFILE.parent/'desktop.lock','a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX|fcntl.LOCK_NB)
            result = run(json.load(sys.stdin))
    except BlockingIOError:
        result = {'error':'Wait for the current Chrome message.'}
    except NotReady as e:
        result = {'error':str(e)}
    except Exception:
        result = {'error':CHECK}
    print(json.dumps(result,ensure_ascii=False))
