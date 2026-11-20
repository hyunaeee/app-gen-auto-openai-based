"""Reproduce the offline icon archives and the small inline SVG library; Python 3.9+."""
import argparse
import base64
import hashlib
import io
import json
import re
import tarfile
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCES = json.loads((ROOT / 'sources.json').read_text(encoding='utf-8'))
MS_LICENSE = 'https://raw.githubusercontent.com/microsoft/fluentui-system-icons/4e8620a7c6ba5fba3f3f3f6908dd06b3a9332be6/LICENSE'
GEOMETRY = {'path', 'g', 'line', 'polyline', 'polygon', 'circle', 'rect', 'ellipse'}
LENGTH = re.compile(r'^[-+0-9.eE]+(?:px)?$')
PATH = re.compile(r'^[MmLlHhVvCcSsQqTtAaZzEe0-9.+,\s-]+$')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def obtain(url, dest):
    if not dest.exists():
        with urllib.request.urlopen(url, timeout=45) as response:
            data = response.read()
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    return dest.read_bytes()


def clean_svg(data):
    src = ET.fromstring(data)
    if src.tag != '{http://www.w3.org/2000/svg}svg':
        raise ValueError('invalid SVG root')
    view_box = src.attrib['viewBox']
    if len(view_box.split()) != 4 or not all(LENGTH.fullmatch(v) for v in view_box.split()):
        raise ValueError('invalid viewBox')
    out = ET.Element('svg', {'xmlns':'http://www.w3.org/2000/svg','viewBox':view_box,'width':'1em','height':'1em','aria-hidden':'true','focusable':'false','fill':'currentColor'})

    def copy(original, target):
        for key, value in original.attrib.items():
            if key in ('stroke','fill'):
                if not re.fullmatch(r'(?:none|currentColor|#[\da-fA-F]{3,8}|black|white)', value):
                    raise ValueError('unexpected paint')
                target.set(key, 'none' if value == 'none' else 'currentColor')
            elif key in ('stroke-linecap','stroke-linejoin','fill-rule','clip-rule'):
                if value not in ('round','square','butt','bevel','miter','evenodd','nonzero'):
                    raise ValueError('unexpected paint rule')
                target.set(key,value)
            elif key in ('stroke-width','stroke-miterlimit','opacity','stroke-opacity','fill-opacity','cx','cy','r','x','y','rx','ry','x1','x2','y1','y2') or (target is not out and key in ('height','width')):
                if not LENGTH.fullmatch(value):
                    raise ValueError('unexpected numeric attribute')
                target.set(key,value)
            elif key in ('d','points'):
                if not PATH.fullmatch(value):
                    raise ValueError('unexpected path geometry')
                target.set(key,' '.join(value.split()))
            elif key not in ('class','aria-hidden','viewBox','width','height','data-slot','version','id','focusable'):
                raise ValueError('unhandled SVG attribute '+key)
        for child in original:
            tag = child.tag.rsplit('}',1)[-1]
            if tag in ('title','desc'):
                continue
            if tag not in GEOMETRY:
                raise ValueError('unexpected element '+tag)
            copy(child,ET.SubElement(target,tag))
    copy(src,out)
    return ET.tostring(out,encoding='unicode',short_empty_elements=True)


def original_assets(src, cache):
    if src['npm']:
        pkg = src['npm']
        url = f"https://registry.npmjs.org/{pkg}/-/{pkg.split('/')[-1]}-{src['version']}.tgz"
        data = obtain(url, cache / (pkg.lstrip('@').replace('/','-')+'.tgz'))
        if 'sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode() != src['integrity']:
            raise ValueError('invalid source checksum '+pkg)
        with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:
            assets={}
            for member in archive:
                if not member.isfile() or not member.name.startswith('package/'):
                    continue
                path=member.name.removeprefix('package/')
                if path=='LICENSE' or path.endswith('.svg') and re.match(src['include'],path):
                    if not re.fullmatch(r'[\w.() /-]+',path) or '..' in path.split('/'):
                        raise ValueError('unsafe member path '+path)
                    assets[path]=archive.extractfile(member).read()
        if src['id']=='fluent':
            notice=obtain(MS_LICENSE,cache/'fluent-license.txt')
            if digest(notice)!='69bc45dc42b9acb96a69823adbc6ae538374e3c0bde169b855b32c48eaaef52f':
                raise ValueError('unrecognized Fluent license file')
            assets['LICENSE']=notice
        return assets,url
    base=f"https://raw.githubusercontent.com/{src['repository']}/{src['version']}/"
    paths=['LICENSE']+[src['template'].format(name,name) for name in src['names'].values()]
    paths += [f'variablefont/MaterialSymbols{face}[FILL,GRAD,opsz,wght].{ext}' for face in ('Outlined','Rounded','Sharp') for ext in ('woff2','codepoints')]
    return {p:obtain(base+urllib.parse.quote(p,safe='/'),cache/'material'/Path(p).name) for p in paths},base


def build(cache):
    archives=ROOT/'archives'
    licenses=ROOT/'licenses'
    archives.mkdir(exist_ok=True)
    licenses.mkdir(exist_ok=True)
    libraries={}
    index=[]
    for src in SOURCES:
        family=src['id']
        assets,url=original_assets(src,cache)
        notice=assets['LICENSE'].decode('utf-8-sig')
        (licenses / (family+'.txt')).write_bytes(assets['LICENSE'])
        archive_path=archives/(family+'.zip')
        with zipfile.ZipFile(archive_path,'w') as bundle:
            for path,data in sorted(assets.items()):
                info=zipfile.ZipInfo(path,(1980,1,1,0,0,0))
                bundle.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=6)
        icons={}
        for role,name in src['names'].items():
            path=src['template'].format(name,name)
            if path not in assets:
                raise ValueError(f'{family} missing {role} {path}')
            icons[role]=clean_svg(assets[path])
        icons['add']=icons['plus']
        attrib={k:src[k] for k in ('name','source','license','version')}
        adaptation=f'{src["name"]} · {src["source"]}\nMO normalized SVG sizes, paint and accessibility attributes for inline use.\n\n'
        libraries[family]={**attrib,'notice':adaptation+notice,'icons':icons}
        entry={**attrib,'id':family,'repository':'https://github.com/'+src['repository'],'distribution':url,'archive':'archives/'+archive_path.name,'sha256':digest(archive_path.read_bytes()),'svgCount':sum(p.endswith('.svg') for p in assets),'licenseFile':'licenses/'+family+'.txt','runtimeCount':len(icons)-1}
        if family=='material':
            entry['fontFaces']=3
            entry['outlinedCodepoints']=len(assets['variablefont/MaterialSymbolsOutlined[FILL,GRAD,opsz,wght].codepoints'].splitlines())
        index.append(entry)
    runtime={'schemaVersion':1,'families':libraries}
    (ROOT/'runtime.json').write_text(json.dumps(runtime,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    (ROOT/'manifest.json').write_text(json.dumps({'schemaVersion':1,'families':index},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f'{len(index)} families, {sum(e["svgCount"] for e in index)} original SVGs, {sum(e["runtimeCount"] for e in index)} runtime SVGs')


if __name__=='__main__':
    arg=argparse.ArgumentParser(description=__doc__)
    arg.add_argument('--cache',required=True,type=Path,help='Download cache outside deployment.')
    build(arg.parse_args().cache)
