"""Conversões do conteúdo do RichTextEditor: HTML ↔ texto simples ↔ Markdown.

A limpeza do HTML (só marcações seguras) é feita na janela de execução; aqui só se lê o que ela devolve, e qualquer HTML,
mesmo estranho, é aceito sem executar nada (usa só o html.parser da biblioteca padrão).
"""

from __future__ import annotations

import html
import re
from html.parser import HTMLParser

_BLOCKS = {"p", "div", "li", "h1", "h2", "h3", "blockquote", "pre", "ul", "ol"}
MAX_CHARS = 2_000_000
SAFE_LINK = re.compile(r"^(https?://|mailto:)", re.IGNORECASE)


def text_to_html(text: str) -> str:
    """Texto simples → parágrafos (cada linha vira um <p>; linhas vazias, parágrafos em branco). Nada de HTML do usuário."""
    lines = str(text).replace("\r\n", "\n").replace("\r", "\n").split("\n")
    return "".join(f"<p>{html.escape(line) if line else '<br>'}</p>" for line in lines)


class _Reader(HTMLParser):
    def __init__(self, markdown: bool) -> None:
        super().__init__(convert_charrefs=True)
        self.markdown = markdown
        self.out: list[str] = []
        self.lists: list[list[int | None]] = []  # [contador] por lista aberta (None = com marcadores)
        self.hrefs: list[str] = []
        self.in_pre = False
        self.skip = 0  # dentro de <script>/<style> o texto não é conteúdo

    def _newline(self) -> None:
        if self.out and not self.out[-1].endswith("\n"):
            self.out.append("\n")

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("script", "style"):
            self.skip += 1
            return
        if self.skip:
            return
        if tag in ("ul", "ol"):
            self._newline()
            self.lists.append([1 if tag == "ol" else None])
            return
        if tag in _BLOCKS:
            self._newline()
        if tag == "br":
            self.out.append("\n")
        if tag == "pre":
            self.in_pre = True  # dentro de <pre> os espaços e quebras de linha contam
        if not self.markdown:
            return
        if tag == "li":
            depth = max(0, len(self.lists) - 1)
            marker = "- "
            if self.lists and self.lists[-1][0] is not None:
                marker = f"{self.lists[-1][0]}. "
                self.lists[-1][0] += 1  # type: ignore[operator]
            self.out.append("  " * depth + marker)
        elif tag in ("b", "strong"):
            self.out.append("**")
        elif tag in ("i", "em"):
            self.out.append("*")
        elif tag in ("s", "strike"):
            self.out.append("~~")
        elif tag == "code" and not self.in_pre:
            self.out.append("`")
        elif tag in ("h1", "h2", "h3"):
            self.out.append("#" * int(tag[1]) + " ")
        elif tag == "blockquote":
            self.out.append("> ")
        elif tag == "pre":
            self.in_pre = True
            self.out.append("```\n")
        elif tag == "a":
            href = dict(attrs).get("href") or ""
            self.hrefs.append(href if SAFE_LINK.match(href) else "")
            self.out.append("[")

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in ("ul", "ol"):
            if self.lists:
                self.lists.pop()
            self._newline()
            return
        if self.markdown:
            if tag in ("b", "strong"):
                self.out.append("**")
            elif tag in ("i", "em"):
                self.out.append("*")
            elif tag in ("s", "strike"):
                self.out.append("~~")
            elif tag == "code" and not self.in_pre:
                self.out.append("`")
            elif tag == "pre":
                self._newline()
                self.out.append("```")
                self.in_pre = False
            elif tag == "a" and self.hrefs:
                href = self.hrefs.pop()
                self.out.append(f"]({href})" if href else "]")
        if tag == "pre":
            self.in_pre = False
        if tag in _BLOCKS:
            self._newline()

    def handle_data(self, data: str) -> None:
        if self.skip:
            return
        self.out.append(data if self.in_pre else re.sub(r"\s+", " ", data))


def _read(markup: str, markdown: bool) -> str:
    reader = _Reader(markdown)
    reader.feed(str(markup)[:MAX_CHARS])
    reader.close()
    text = "".join(reader.out)
    lines = [line.rstrip() for line in text.split("\n")]
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    return "\n".join(re.sub(r"[ ]{2,}(?=\S)", " ", l) if not l.startswith(" ") else l for l in lines)


def html_to_text(markup: str) -> str:
    """Conteúdo sem formatação: um parágrafo por linha."""
    return _read(markup, False)


def html_to_markdown(markup: str) -> str:
    return _read(markup, True)
