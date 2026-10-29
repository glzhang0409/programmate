from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


OUT = "航辅导_项目改造与服务器部署总结.docx"
FONT = "STSong"
BLUE = "2E74B5"
DARK_BLUE = "1F4D78"
INK = "0B2545"
MUTED = "666666"
LIGHT_BLUE = "E8EEF5"
LIGHT_GRAY = "F2F4F7"
GREEN = "1F6B45"
GOLD = "7A5A00"
RED = "9B1C1C"


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=80, start=120, bottom=80, end=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin}"))
        if node is None:
            node = OxmlElement(f"w:{margin}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_cell_width(cell, width_dxa):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_w = tc_pr.find(qn("w:tcW"))
    if tc_w is None:
        tc_w = OxmlElement("w:tcW")
        tc_pr.append(tc_w)
    tc_w.set(qn("w:w"), str(width_dxa))
    tc_w.set(qn("w:type"), "dxa")


def set_table_geometry(table, widths, indent=120):
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    tbl = table._tbl
    tbl_pr = tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(sum(widths)))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(indent))
    tbl_ind.set(qn("w:type"), "dxa")
    grid = tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        for idx, cell in enumerate(row.cells):
            set_cell_width(cell, widths[idx])
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def set_table_borders(table, color="B7C3D0", size="6"):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.first_child_found_in("w:tblBorders")
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        tag = f"w:{edge}"
        element = borders.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), size)
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)


def mark_header_row(row):
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def set_font(run, size=11, color="000000", bold=False, italic=False):
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    run.bold = bold
    run.italic = italic


def style_paragraph(paragraph, before=0, after=6, line=1.25, alignment=None):
    fmt = paragraph.paragraph_format
    fmt.space_before = Pt(before)
    fmt.space_after = Pt(after)
    fmt.line_spacing = line
    if alignment is not None:
        paragraph.alignment = alignment


def set_style(style, size=11, color="000000", bold=False, before=0, after=6, line=1.25):
    style.font.size = Pt(size)
    style.font.color.rgb = RGBColor.from_string(color)
    style.font.bold = bold
    style.paragraph_format.space_before = Pt(before)
    style.paragraph_format.space_after = Pt(after)
    style.paragraph_format.line_spacing = line


def add_field(paragraph, field):
    run = paragraph.add_run()
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), field)
    run._r.append(fld)
    return run


def add_hyperlink(paragraph, text, url):
    part = paragraph.part
    relationship_id = part.relate_to(url, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", is_external=True)
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), relationship_id)
    new_run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), BLUE)
    r_pr.append(color)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    r_pr.append(underline)
    new_run.append(r_pr)
    text_node = OxmlElement("w:t")
    text_node.text = text
    new_run.append(text_node)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)


def add_body(doc, text, after=6, bold_prefix=None):
    p = doc.add_paragraph(style="Normal")
    style_paragraph(p, after=after)
    if bold_prefix and text.startswith(bold_prefix):
        set_font(p.add_run(bold_prefix), bold=True)
        set_font(p.add_run(text[len(bold_prefix):]))
    else:
        set_font(p.add_run(text))
    return p


def add_bullet(doc, text, level=0):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.left_indent = Inches(0.375 + 0.25 * level)
    p.paragraph_format.first_line_indent = Inches(-0.188)
    style_paragraph(p, after=4, line=1.25)
    set_font(p.add_run(text))
    return p


def add_numbered(doc, text):
    p = doc.add_paragraph(style="List Number")
    p.paragraph_format.left_indent = Inches(0.375)
    p.paragraph_format.first_line_indent = Inches(-0.188)
    style_paragraph(p, after=4, line=1.25)
    set_font(p.add_run(text))
    return p


def add_heading(doc, text, level=1):
    p = doc.add_paragraph(style=f"Heading {level}")
    set_font(p.add_run(text), size={1: 16, 2: 13, 3: 12}[level], color=BLUE if level < 3 else DARK_BLUE, bold=True)
    return p


def add_callout(doc, label, text, fill="F4F6F9", color=INK):
    p = doc.add_paragraph()
    style_paragraph(p, before=4, after=10, line=1.2)
    p.paragraph_format.left_indent = Inches(0.12)
    p.paragraph_format.right_indent = Inches(0.12)
    p_pr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    p_pr.append(shd)
    borders = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "18")
    left.set(qn("w:space"), "8")
    left.set(qn("w:color"), color)
    borders.append(left)
    p_pr.append(borders)
    set_font(p.add_run(f"{label}  "), bold=True, color=color)
    set_font(p.add_run(text), color=color)
    return p


def add_status_table(doc):
    rows = [
        ("部署目标", "10.212.85.135", "HTTP 80 端口"),
        ("部署目录", "/opt/hangfudao", "current 指向 20260811_102700"),
        ("认证方式", "北航 CAS", "服务地址固定为 http://10.212.85.135/"),
        ("大模型", "Qwen 3.8", "实际可用模型：qwen3.8-max"),
        ("容器编排", "Docker Compose", "Nginx / Flask / MySQL / Redis"),
        ("数据持久化", "服务器共享目录", "shared/mysql、shared/redis"),
    ]
    table = doc.add_table(rows=1, cols=3)
    set_table_geometry(table, [1900, 3300, 4160])
    set_table_borders(table)
    headers = ["项目", "配置", "结果 / 说明"]
    mark_header_row(table.rows[0])
    for i, value in enumerate(headers):
        cell = table.rows[0].cells[i]
        set_cell_shading(cell, LIGHT_BLUE)
        p = cell.paragraphs[0]
        style_paragraph(p, after=0, line=1.15, alignment=WD_ALIGN_PARAGRAPH.CENTER)
        set_font(p.add_run(value), bold=True, color=INK)
    for row in rows:
        cells = table.add_row().cells
        for i, value in enumerate(row):
            p = cells[i].paragraphs[0]
            style_paragraph(p, after=0, line=1.15, alignment=WD_ALIGN_PARAGRAPH.LEFT if i else WD_ALIGN_PARAGRAPH.CENTER)
            set_font(p.add_run(value), size=10.5)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def add_check_table(doc):
    rows = [
        ("服务器可达性", "SSH 登录、系统检查", "通过"),
        ("Docker 环境", "Docker Engine / Compose 正常", "通过"),
        ("配置校验", "Compose config --quiet", "通过"),
        ("应用健康", "/healthz 返回 {\"status\":\"ok\"}", "通过"),
        ("依赖就绪", "/readyz 返回 {\"status\":\"ready\"}", "通过"),
        ("未登录保护", "/api/auth/me 返回 HTTP 401", "通过"),
        ("CAS 跳转", "HTTP 302 至北航 SSO，service 参数正确", "通过"),
        ("Qwen 调用", "qwen3.8-max 实测返回 OK", "通过"),
        ("容器状态", "flask-app、mysql、redis、nginx 均 healthy", "通过"),
    ]
    table = doc.add_table(rows=1, cols=3)
    set_table_geometry(table, [2300, 4900, 2160])
    set_table_borders(table)
    mark_header_row(table.rows[0])
    for i, value in enumerate(["检查项", "验证内容", "结果"]):
        cell = table.rows[0].cells[i]
        set_cell_shading(cell, LIGHT_BLUE)
        p = cell.paragraphs[0]
        style_paragraph(p, after=0, line=1.15, alignment=WD_ALIGN_PARAGRAPH.CENTER)
        set_font(p.add_run(value), bold=True, color=INK)
    for idx, row in enumerate(rows):
        cells = table.add_row().cells
        if idx % 2 == 1:
            for cell in cells:
                set_cell_shading(cell, "FAFBFC")
        for i, value in enumerate(row):
            p = cells[i].paragraphs[0]
            style_paragraph(p, after=0, line=1.15, alignment=WD_ALIGN_PARAGRAPH.CENTER if i == 2 else WD_ALIGN_PARAGRAPH.LEFT)
            set_font(p.add_run(value), size=10.5, color=GREEN if i == 2 else "000000", bold=i == 2)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def main():
    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)

    styles = doc.styles
    set_style(styles["Normal"], size=11, after=6, line=1.25)
    set_style(styles["List Bullet"], size=11, after=4, line=1.25)
    set_style(styles["List Number"], size=11, after=4, line=1.25)
    set_style(styles["Heading 1"], size=16, color=BLUE, bold=True, before=18, after=10, line=1.15)
    set_style(styles["Heading 2"], size=13, color=BLUE, bold=True, before=14, after=7, line=1.15)
    set_style(styles["Heading 3"], size=12, color=DARK_BLUE, bold=True, before=10, after=5, line=1.15)

    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    style_paragraph(header, after=0, line=1.0)
    set_font(header.add_run("航辅导｜项目改造与服务器部署记录"), size=9, color=MUTED)
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    style_paragraph(footer, after=0, line=1.0)
    set_font(footer.add_run("内部技术记录  ·  第 "), size=9, color=MUTED)
    page_run = add_field(footer, "PAGE")
    set_font(page_run, size=9, color=MUTED)
    set_font(footer.add_run(" 页"), size=9, color=MUTED)

    # Masthead
    p = doc.add_paragraph()
    style_paragraph(p, before=14, after=4, line=1.0)
    set_font(p.add_run("部署总结 / TECHNICAL DELIVERY RECORD"), size=10, color=BLUE, bold=True)
    p = doc.add_paragraph()
    style_paragraph(p, after=5, line=1.0)
    set_font(p.add_run("航辅导项目改造与服务器部署总结"), size=24, color=INK, bold=True)
    p = doc.add_paragraph()
    style_paragraph(p, after=16, line=1.15)
    set_font(p.add_run("从本地功能调整、统一认证接入，到 Docker 生产环境上线与验收"), size=13, color=MUTED)
    for label, value in [
        ("项目版本", "programmate / v4_duijie 工作副本"),
        ("部署环境", "Ubuntu 22.04.4 LTS · x86_64 · 10.212.85.135"),
        ("部署时间", "2026 年 8 月 11 日"),
        ("文档状态", "已部署并完成自动化验收；待用户完成一次真实 CAS 登录体验确认"),
    ]:
        p = doc.add_paragraph()
        style_paragraph(p, after=2, line=1.15)
        set_font(p.add_run(f"{label}："), bold=True, color=INK)
        set_font(p.add_run(value))
    add_callout(doc, "结论", "服务器端部署已完成。四个生产容器均通过健康检查，外部访问会跳转到北航统一认证，qwen3.8-max 已完成真实接口调用验证。", fill="EAF4EE", color=GREEN)

    add_heading(doc, "一、需求与资料依据", 1)
    add_body(doc, "本次工作围绕三个连续目标展开：将项目与指定的 GitHub v4_duijie 版本保持一致；调整登录后的默认页面、返回按钮和模型选择；依据《系统登录集成接口.pdf》及给出的服务器信息完成生产部署。")
    p = doc.add_paragraph()
    style_paragraph(p, after=4)
    set_font(p.add_run("参考仓库："), bold=True)
    add_hyperlink(p, "GitHub v4_duijie 分支", "https://github.com/glzhang0409/programmate/tree/v4_duijie")
    p = doc.add_paragraph()
    style_paragraph(p, after=4)
    set_font(p.add_run("大模型接口："), bold=True)
    add_hyperlink(p, "DashScope OpenAI 兼容接口", "https://dashscope.aliyuncs.com/compatible-mode/v1")
    add_body(doc, "认证资料明确采用页面跳转方式完成统一认证，并以服务器地址作为回调 service；因此生产配置使用 http://10.212.85.135/，该地址必须与统一认证平台白名单完全一致。")

    add_heading(doc, "二、前端与登录体验改造", 1)
    add_heading(doc, "2.1 登录后的默认界面", 2)
    add_body(doc, "将登录完成后的默认视图设为航辅导知识点选择界面，即原本通过 5001 端口访问的主界面。用户认证成功后不再先进入其他首页，而是直接进入课程周次与知识点选择页面。")
    add_bullet(doc, "保留知识点分组、展开/收起和历史记录等原有交互。")
    add_bullet(doc, "隐藏该界面左上角的“返回主页”按钮，避免用户从主学习入口返回到不需要展示的首页。")
    add_bullet(doc, "对直接访问静态 HTML 和 API 的请求统一增加认证保护。")
    add_heading(doc, "2.2 模型选择与大模型调用", 2)
    add_body(doc, "将左上角模型选择器收敛为单一的“Qwen 3.8”选项，移除编程模型、思考模型和 glm 等其他选择。所有使用大模型的功能统一读取同一套 Qwen 配置。")
    add_bullet(doc, "接口基地址：DashScope OpenAI 兼容接口。")
    add_bullet(doc, "优先尝试 qwen3.8-plus；实际测试返回 404，确认不可用。")
    add_bullet(doc, "切换为 qwen3.8-max；服务器容器内实测调用返回 OK。")
    add_bullet(doc, "API Key 不写入代码和镜像，生产环境通过 /opt/hangfudao/shared/.env 注入。")

    add_heading(doc, "三、北航 CAS 统一认证接入", 1)
    add_body(doc, "新增 cas_auth.py，并重构 app.py 中原有的无签名 token 登录逻辑，改为服务端验证 CAS ticket，再创建 Redis-backed 会话。认证流程如下：")
    for text in [
        "未登录用户访问 / 时，服务端生成 CAS service 参数并 302 跳转至北航 SSO 登录页。",
        "北航认证成功后回调 /?ticket=...。",
        "服务端使用 CAS_VALIDATE_URL 向北航校验 ticket，不信任浏览器直接提交的用户身份。",
        "解析 employeeNumber，缺失时回退使用 user，创建或更新 Student 记录。",
        "建立服务端会话，随后 303 重定向到不带 ticket 的根地址，避免 ticket 留在地址栏。",
        "/logout 清理本地会话并跳转 CAS logout；/healthz、/readyz、/api/auth/me 分别用于健康、就绪和登录状态检查。",
    ]:
        add_numbered(doc, text)
    add_callout(doc, "注意", "CAS 白名单必须精确包含 http://10.212.85.135/。如果实际登录时出现 INVALID_SERVICE，应先检查白名单中的协议、IP 和末尾斜杠。", fill="FFF7E6", color=GOLD)

    add_heading(doc, "四、本地生产化准备与验证", 1)
    add_body(doc, "在上传服务器前，完成了生产配置、容器化和本地集成验证，核心文件包括：")
    for text in [
        "docker-compose.prod.yml：四服务生产编排、健康检查、自动重启、日志轮转和内部网络。",
        "nginx.prod.conf：统一对外暴露 80 端口，反向代理到 Flask，转发 API、静态资源和 CAS 相关请求。",
        ".env.production.example：生产环境变量模板，包含 CAS、MySQL、Redis、Qwen 和管理员配置。",
        ".dockerignore：排除本地 Git 历史、临时文件、数据库目录和缓存。",
        "Dockerfile：固定 Python 版本和关键依赖，使用 Gunicorn 单 worker + 多线程以兼容项目内的教学会话状态。",
        "test_cas_auth.py：CAS ticket 校验、XML 解析和错误响应测试。",
    ]:
        add_bullet(doc, text)
    add_body(doc, "本地验证结果：CAS 单元测试 3 项通过；Compose 配置校验通过；生产镜像构建通过；隔离 MySQL/Redis/Flask 栈通过；模拟 CAS 回调通过；Nginx 配置测试通过。")

    add_heading(doc, "五、服务器连接与环境准备", 1)
    add_body(doc, "服务器恢复 SSH 后，使用用户提供的 beihang 账户连接。首次检查确认服务器为 Ubuntu 22.04.4 LTS、x86_64，内存约 15 GiB，根分区总容量约 19 GB，80 端口当时空闲，/opt/hangfudao 尚不存在。")
    add_numbered(doc, "执行 apt-get update，更新 Ubuntu 软件包索引。")
    add_numbered(doc, "安装 docker.io 与 docker-compose-v2，并确认 Docker Engine 与 Compose 版本可用。")
    add_numbered(doc, "创建 /opt/hangfudao、releases、shared、shared/mysql 和 shared/redis 目录，并将部署目录归属 beihang。")
    add_numbered(doc, "将本地运行源码通过 rsync 上传到 /opt/hangfudao/releases/20260811_102700，排除 .git、docker-data、tmp、Python 缓存等本地内容。")
    add_numbered(doc, "建立 /opt/hangfudao/current 符号链接，指向本次 release。")

    add_heading(doc, "六、生产配置与容器部署", 1)
    add_body(doc, "生产配置写入 /opt/hangfudao/shared/.env，并设置 600 权限。Flask SECRET_KEY、MySQL 应用密码、MySQL root 密码和管理员密码均在服务器端随机生成；Qwen API Key 从本地环境安全传输后写入生产配置，临时文件随后清理。")
    add_status_table(doc)
    add_heading(doc, "6.1 镜像源处理", 2)
    add_body(doc, "第一次启动时 Docker Hub registry-1.docker.io 连接超时。为适应服务器网络环境，对基础镜像做了镜像源切换并重新构建：")
    add_bullet(doc, "MySQL：docker.m.daocloud.io/library/mysql:8.0。")
    add_bullet(doc, "Nginx：docker.1ms.run/nginx:1.27-alpine。")
    add_bullet(doc, "Redis：docker.1ms.run/redis:7-alpine。")
    add_bullet(doc, "Python 基础镜像：docker.m.daocloud.io/library/python:3.10-slim。")
    add_body(doc, "重新拉取后，Flask 镜像在服务器 x86_64 环境完成构建，避免直接使用本地 Mac 架构镜像。")
    add_heading(doc, "6.2 Nginx 健康检查修正", 2)
    add_body(doc, "部署后发现 Nginx 日志中 worker_connections=2048 高于容器当前文件句柄上限 1024，同时健康检查使用 localhost 时在容器内优先解析到 IPv6 回环地址。已完成两项修正：")
    add_bullet(doc, "worker_connections 调整为 1024，消除资源配置警告。")
    add_bullet(doc, "健康检查地址由 http://localhost/healthz 改为 http://127.0.0.1/healthz。")
    add_body(doc, "修正后 Nginx 健康状态变为 healthy，日志无相关警告。")

    add_heading(doc, "七、上线验收结果", 1)
    add_check_table(doc)
    add_heading(doc, "7.1 当前容器状态", 2)
    add_body(doc, "最终服务器状态为：flask-app healthy、mysql healthy、redis healthy、nginx healthy；仅 Nginx 对外映射 0.0.0.0:80，Flask、MySQL 和 Redis 保持在 Docker 内部网络。")
    add_heading(doc, "7.2 外部访问行为", 2)
    add_body(doc, "从外部请求 http://10.212.85.135/ 已获得 HTTP 302，并跳转到：")
    p = doc.add_paragraph()
    style_paragraph(p, after=8, line=1.15)
    set_font(p.add_run("https://sso.buaa.edu.cn/login?service=http%3A%2F%2F10.212.85.135%2F"), size=10.5, color=BLUE)
    add_body(doc, "这证明 Nginx、Flask、CAS 配置和 service 参数已经连通。由于真实北航账号登录需要用户本人操作，本次自动化验收没有代替用户完成最终 SSO 页面登录。")

    add_heading(doc, "八、运维方式与后续事项", 1)
    add_body(doc, "日常查看服务状态：")
    p = doc.add_paragraph()
    style_paragraph(p, after=8, line=1.15)
    set_font(p.add_run("cd /opt/hangfudao/current\nsudo docker compose --env-file /opt/hangfudao/shared/.env -f docker-compose.prod.yml ps"), size=10.5, color=INK)
    add_body(doc, "查看日志：")
    p = doc.add_paragraph()
    style_paragraph(p, after=8, line=1.15)
    set_font(p.add_run("sudo docker compose --env-file /opt/hangfudao/shared/.env -f docker-compose.prod.yml logs -f flask-app"), size=10.5, color=INK)
    add_body(doc, "建议后续完成以下事项：")
    add_bullet(doc, "使用北航真实账号访问 http://10.212.85.135/，确认登录后直接出现目标主界面。")
    add_bullet(doc, "若出现 INVALID_SERVICE，协调统一认证管理员复核 CAS 白名单。")
    add_bullet(doc, "由于 API Key 曾在聊天中传递，正式使用前建议在阿里云控制台轮换该 Key，再更新 shared/.env 并重启 flask-app。")
    add_bullet(doc, "服务器根分区部署后剩余约 4.8 GB，后续应定期检查 Docker 镜像、构建缓存和日志占用。")
    add_bullet(doc, "当前使用 IP + HTTP，若面向公网或长期正式使用，建议后续配置域名、HTTPS 证书并同步更新 CAS service 白名单。")

    add_heading(doc, "附录：本次新增或调整的本地文件", 1)
    for text in [
        "app.py：CAS 登录、会话、认证保护和健康接口。",
        "cas_auth.py：CAS ticket 校验与用户信息解析。",
        "static/hangfudao.js：登录状态、默认主界面和 Qwen 单模型选择。",
        "app_push.py、data/student_mapping.json：同步移除旧 cgtoken 依赖。",
        "Dockerfile、docker-compose.prod.yml、nginx.prod.conf、.env.production.example、.dockerignore：生产部署文件。",
        "test_cas_auth.py：CAS 相关单元测试。",
    ]:
        add_bullet(doc, text)
    add_callout(doc, "交付结论", "项目已完成从本地改造到服务器 Docker 上线的闭环。当前不需要再次安装依赖或手工启动容器，用户只需完成一次真实北航统一认证登录确认即可进入使用阶段。", fill="EAF4EE", color=GREEN)

    doc.core_properties.title = "航辅导项目改造与服务器部署总结"
    doc.core_properties.subject = "项目功能改造、CAS 认证接入与 Docker 生产部署记录"
    doc.core_properties.author = "Codex"
    doc.core_properties.keywords = "航辅导, Docker, CAS, Qwen, 部署"
    doc.save(OUT)


if __name__ == "__main__":
    main()
