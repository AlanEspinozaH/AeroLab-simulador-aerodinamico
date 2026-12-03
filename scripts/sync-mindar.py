"""Regenerate the pinned browser-only MindAR artifact and its demo target."""
import base64
import hashlib
import io
import json
from pathlib import Path
import tarfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REVISION = 'fb5db87b1e5076ba86fde82101955da70b629a1c'
ARCHIVE = 'https://registry.npmjs.org/mind-ar/-/mind-ar-1.2.5.tgz'
ARCHIVE_HASH = 'e14a0f6e1bdd85beb757d72354999a967efcaaac2fc9a036ce1852ea2d6c5193'
TARGET_BASE = (f'https://raw.githubusercontent.com/hiukim/mind-ar-js/{REVISION}/'
               'examples/image-tracking/assets/card-example/')
TARGET_HASHES = {
    'png': '8d54def2c72c6a66e2100c94e98fd97643e396ab6776d5b11e6d8ac00ed753d7',
    'mind': '85b6ca67a4a9b78556be69f81149abc1e5845bb548e871854e1aaea1be96ab75',
}
BROWSER_PACKAGES = (
    '@tensorflow/tfjs', '@msgpack/msgpack', 'mathjs', 'ml-matrix', 'svd-js', 'tinyqueue', 'seedrandom',
)
SOURCE_LICENSES = {
    '@tensorflow/tfjs': (
        'https://raw.githubusercontent.com/tensorflow/tfjs/tfjs-v4.16.0/LICENSE',
        'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
    ),
    'decimal.js': (
        'https://raw.githubusercontent.com/MikeMcl/decimal.js/v10.4.3/LICENCE.md',
        '0c16a029d42979cab61f74b1a3fa06f4598757d348631624b1ee7667597c9fe8',
    ),
}


def fetch(url, expected):
    with urlopen(url, timeout=30) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'Unexpected SHA-256 for {url}')
    return data


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f'Unexpected upstream code: {old[:120]}')
    return text.replace(old, new, 1)


def browser_notices(mindar_license):
    lock_url = f'https://raw.githubusercontent.com/hiukim/mind-ar-js/{REVISION}/package-lock.json'
    with urlopen(lock_url, timeout=30) as response:
        packages = json.load(response)['packages']
    names = set()
    remaining = list(BROWSER_PACKAGES)
    while remaining:
        name = remaining.pop()
        if name in names:
            continue
        names.add(name)
        # The TensorFlow.js group in the browser bundle shares the Apache license.
        if name != '@tensorflow/tfjs':
            remaining.extend(packages[f'node_modules/{name}'].get('dependencies', {}))
    sections = [b'MindAR 1.2.5 y tarjeta de ejemplo\n\n' + mindar_license]
    for name in sorted(names):
        entry = packages[f'node_modules/{name}']
        if name in SOURCE_LICENSES:
            sections.append(license_section(name, entry, [fetch(*SOURCE_LICENSES[name])]))
            continue
        expected = base64.b64decode(entry['integrity'].removeprefix('sha512-'))
        with urlopen(entry['resolved'], timeout=30) as response:
            data = response.read()
        if hashlib.sha512(data).digest() != expected:
            raise ValueError(f'Unexpected SHA-512 for {name}')
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            texts = [archive.extractfile(member).read() for member in archive
                     if member.isfile() and member.name.split('/') == ['package', Path(member.name).name]
                     and Path(member.name).name.upper().startswith(('LICENSE', 'NOTICE', 'COPYING'))]
            if name in ('javascript-natural-sort', 'seedrandom'):
                script = 'naturalSort.js' if name == 'javascript-natural-sort' else 'seedrandom.js'
                text = archive.extractfile(f'package/{script}').read()
                texts = [text.split(b'*/', 1)[0] + b'*/']
                if name == 'javascript-natural-sort':
                    _, _, mit_terms = mindar_license.partition(b'Permission')
                    texts.append(b'MIT License\n\nPermission' + mit_terms)
        if not texts:
            raise ValueError(f'Missing license for {name}')
        sections.append(license_section(name, entry, texts))
    combined = (b'\n\n' + b'-' * 72 + b'\n\n').join(section.strip() for section in sections)
    return b'\n'.join(line.rstrip() for line in combined.splitlines()) + b'\n'


def license_section(name, entry, texts):
    return f'{name} {entry["version"]}\n\n'.encode() + b'\n\n'.join(texts)


def patch_three(text):
    text = replace_once(text, 'sRGBEncoding as Si', 'SRGBColorSpace as Si')
    text = replace_once(text, 'this.renderer.outputEncoding', 'this.renderer.outputColorSpace')
    text = replace_once(text, ', window.addEventListener("resize", this.resize.bind(this))', '')
    # The application owns the camera, so remove upstream camera entry points.
    start = text.index('  async start() {\n    this.ui.showLoading()')
    end = text.index('  addAnchor(e) {', start)
    text = text[:start] + text[end:]
    start = text.index('  _startVideo() {')
    end = text.index('  _startAR() {', start)
    text = text[:start] + text[end:]
    text = replace_once(text, 'new Ti({ antialias: !0, alpha: !0 })', 'new Ti({ alpha: !0 })')
    text = replace_once(text, '  _startAR() {\n    return new Promise(async (e, t) => {\n',
                        '  async startFromTargetBuffer(buffer, signal) {\n    signal.throwIfAborted();\n    {\n')
    text = replace_once(text, 'await this.controller.addImageTargets(this.imageTargetSrc);',
                        'this.controller.addImageTargetsFromBuffer(buffer);\n'
                        '      if (r.length !== 1) throw new Error("Expected exactly one MindAR target");')
    text = replace_once(text, '      await this.controller.dummyRun(this.video), this.ui.hideLoading(), '
                        'this.ui.showScanning(), this.controller.processVideo(this.video), e();\n    });',
                        '      await this.controller.dummyRun(this.video);\n'
                        '      signal.throwIfAborted();\n    }')
    text = replace_once(text, 'window.MINDAR || (window.MINDAR = {});\n'
                        'window.MINDAR.IMAGE || (window.MINDAR.IMAGE = {});\n'
                        'window.MINDAR.IMAGE.MindARThree = Zb;\nwindow.MINDAR.IMAGE.tf = Qb;\n', '')
    return replace_once(text, 'Zb as MindARThree\n', 'Zb as MindARThree, Qb as trackingTensorFlow\n')


def patch_controller(text):
    old = '    (async () => {\n      for (; this.processingVideo; ) {\n        const s = this.inputLoader.loadInput(t);'
    new = ('    this.processingTask = (async () => {\n      for (; this.processingVideo; ) {\n'
           '        const s = this.inputLoader.loadInput(t);\n        try {')
    text = replace_once(text, old, new)
    old = ('        s.dispose(), this.onUpdate && this.onUpdate({ type: "processDone" }), await rd.nextFrame();\n'
           '      }\n    })();\n  }\n  stopProcessVideo() {\n    this.processingVideo = !1;\n  }')
    new = ('        } finally { s.dispose(); }\n'
           '        if (!this.processingVideo) break;\n'
           '        this.onUpdate && this.onUpdate({ type: "processDone" });\n'
           '        await new Promise(resolve => {\n'
           '          this.resolveFrame = resolve;\n'
           '          this.frameId = requestAnimationFrame(resolve);\n'
           '        });\n        this.resolveFrame = null;\n'
           '      }\n    })();\n    return this.processingTask;\n  }\n'
           '  stopProcessVideo() {\n    this.processingVideo = !1;\n'
           '    if (this.resolveFrame) {\n      cancelAnimationFrame(this.frameId);\n'
           '      this.resolveFrame();\n    }\n  }')
    return replace_once(text, old, new)


def main():
    with tarfile.open(fileobj=io.BytesIO(fetch(ARCHIVE, ARCHIVE_HASH))) as package:
        parts = {name: package.extractfile(f'package/{name}').read() for name in (
            'dist/mindar-image-three.prod.js', 'dist/controller-mGt1s8dJ.js',
            'dist/ui-fBadYuor.js', 'LICENSE',
        )}
    output = {ROOT / 'src/ar/vendor' / Path(name).name: content for name, content in parts.items()}
    for name, patch in [('mindar-image-three.prod.js', patch_three), ('controller-mGt1s8dJ.js', patch_controller)]:
        path = ROOT / 'src/ar/vendor' / name
        output[path] = patch(output[path].decode('utf-8')).encode('utf-8')
    for extension, digest in TARGET_HASHES.items():
        output[ROOT / f'public/targets/target.{extension}'] = fetch(TARGET_BASE + f'card.{extension}', digest)
    output[ROOT / 'public/licenses/mindar.txt'] = browser_notices(parts['LICENSE'])
    for path, content in output.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        print(f'{hashlib.sha256(content).hexdigest()}  {path.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
