#!/usr/bin/env python3
"""拆分 site/index.html 为模块化结构（css/ + js/ + views/ + 骨架 index.html）。

原则：只搬移、不转换、零内容改写。
- 3 个 <style> 块 -> css/base.css(前两个合并) + css/llm-edit.css，head 换成 <link>（顺序保持）
- 5 个 view section 内容 -> views/<name>.html（括号平衡提取，字节级原样），原 section 换成
  带 data-src 的空容器（保留原 class/data-view/active）
- 尾部 <script> 内容 -> js/app.raw.js（原样提取供对照）；改造版 js/app.js 由外部 Write 提供；
  骨架里换成 <script src="js/app.js"></script>
- 其余一切（meta/title/header/toc/抽屉/footer/注释）原样保留
"""
import re, os

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, 'index.html')
html = open(SRC, encoding='utf-8').read()

# ---------------- 1) head 里的 3 个 <style> ----------------
head_end = html.index('</head>')
head = html[:head_end]
rest = html[head_end:]  # 从 '</head>' 开始，含 body

starts = [m.start() for m in re.finditer(r'<style\b', head)]
assert len(starts) == 3, ('style 数 != 3', len(starts))
opens = [head.index('>', s) + 1 for s in starts]
ends   = [head.index('</style>', o) + len('</style>') for o in opens]
s1 = head[opens[0]:ends[0] - len('</style>')]
s2 = head[opens[1]:ends[1] - len('</style>')]
s3 = head[opens[2]:ends[2] - len('</style>')]

new_head = (head[:starts[0]]
            + '<link rel="stylesheet" href="css/base.css">'
            + head[ends[0]:starts[1]]
            + head[ends[1]:starts[2]]
            + '<link rel="stylesheet" href="css/llm-edit.css">'
            + head[ends[2]:])

os.makedirs(os.path.join(BASE, 'css'), exist_ok=True)
open(os.path.join(BASE, 'css', 'base.css'), 'w', encoding='utf-8').write(s1 + '\n' + s2)
open(os.path.join(BASE, 'css', 'llm-edit.css'), 'w', encoding='utf-8').write(s3)
print('css/base.css     : %.0f KB' % ((len(s1) + len(s2)) / 1024))
print('css/llm-edit.css : %.0f KB' % (len(s3) / 1024))

# ---------------- 2) body 里的 5 个 view ----------------
VIEW_NAMES = ['finance', 'ml', 'llm', 'circuit', 'hpc']

def extract_view(h, name):
    """返回 (原开标签, view 内容, view 结束(含 </section>)之后的偏移)"""
    m = re.search(r'<section\b[^>]*data-view="%s"[^>]*>' % name, h, re.S)
    assert m, ('view 未找到', name)
    open_tag = m.group(0)
    start = m.end(); i = start; depth = 1; L = len(h)
    op, cl = '<section', '</section>'
    while i < L:
        io = h.find(op, i); ic = h.find(cl, i)
        if io == -1: io = L
        if ic == -1: ic = L
        if ic < io:
            depth -= 1
            if depth == 0:
                return open_tag, h[start:ic], ic + len(cl)
            i = ic + len(cl)
        else:
            depth += 1; i = io + len(op)
    raise RuntimeError('括号不平衡: ' + name)

os.makedirs(os.path.join(BASE, 'views'), exist_ok=True)
body = rest
for name in reversed(VIEW_NAMES):  # 从后往前替换，前面的 view 位置不受影响
    open_tag, content, end_off = extract_view(body, name)
    new_open = open_tag[:-1] + ' data-src="views/%s.html">' % name
    pos = body.find(open_tag)
    assert pos >= 0
    open(os.path.join(BASE, 'views', name + '.html'), 'w', encoding='utf-8').write(content)
    print('views/%-11s : %7.0f KB' % (name + '.html', len(content) / 1024))
    body = body[:pos] + new_open + '</section>' + body[end_off:]  # 补回 </section> 闭合！

# ---------------- 3) 尾部 <script> ----------------
m = re.search(r'<script>[\s\S]*?</script>(\s*)</body>', body)
assert m, '尾部 script 未找到'
js_block = m.group(0)
js_inner = js_block[len('<script>'):js_block.index('</script>')]
body = body.replace(js_block, '<script src="js/app.js"></script>' + m.group(1) + '</body>', 1)
os.makedirs(os.path.join(BASE, 'js'), exist_ok=True)
open(os.path.join(BASE, 'js', 'app.raw.js'), 'w', encoding='utf-8').write(js_inner)
print('js/app.raw.js    : %5.1f KB (原样提取，供对照)' % (len(js_inner) / 1024))

# ---------------- 4) 写骨架 index.html ----------------
# 注意：new_head 已包含原始 <!DOCTYPE>/<html>/<head> 前缀（从原文件头到 </head> 前），
# 不要再套一层 doctype。
bm = re.search(r'<body([^>]*)>', body)
body_inner = body[bm.end():]
new_html = new_head + '\n</head>\n<body' + bm.group(1) + '>' + body_inner
open(os.path.join(BASE, 'index.html'), 'w', encoding='utf-8').write(new_html)
print('index.html 骨架   : %.0f KB' % (len(new_html) / 1024))
print('拆分完成')
