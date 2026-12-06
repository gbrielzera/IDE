"""Estruturas de texto dos componentes de dados: árvore (TreeView), pontos (Chart) e propriedades (PropertyGrid).

Mesma lógica de src/renderer/src/components/structures.ts; os dois são testados com tests/fixtures/structures_vectors.json.
"""

from __future__ import annotations

import re
from typing import Any

_NUMBER = re.compile(r"^-?\d+(\.\d+)?$")


def number(text: str) -> int | float:
    return float(text) if "." in text else int(text)


def format_number(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def one_line(text: Any) -> str:
    return re.sub(r"[\r\n]+", " ", "" if text is None else str(text)).strip()


# ---------------- árvore ----------------
def parse_tree(nodes: list[Any]) -> list[dict[str, Any]]:
    """Cada texto vira um nó; ">" no começo marca o nível (">>" é filho de filho). Níveis pulados são ajustados."""
    flat: list[dict[str, Any]] = []
    stack: list[str] = []
    prev = -1
    for raw in nodes or []:
        text = str(raw)
        depth = len(text) - len(text.lstrip(">"))
        text = text.lstrip(">").strip()
        if not text:
            continue
        depth = min(depth, prev + 1)
        del stack[depth:]
        stack.append(text)
        flat.append({"text": text, "depth": depth, "path": "/".join(stack), "has_children": False})
        prev = depth
    for i in range(len(flat) - 1):
        flat[i]["has_children"] = flat[i + 1]["depth"] > flat[i]["depth"]
    return flat


def serialize_tree(flat: list[dict[str, Any]]) -> list[str]:
    return [">" * n["depth"] + n["text"] for n in flat]


def visible_indexes(flat: list[dict[str, Any]], expanded: set[str]) -> list[int]:
    out: list[int] = []
    hide_depth: int | None = None
    for i, n in enumerate(flat):
        if hide_depth is not None and n["depth"] > hide_depth:
            continue
        hide_depth = None
        out.append(i)
        if n["has_children"] and n["path"] not in expanded:
            hide_depth = n["depth"]
    return out


def subtree_end(flat: list[dict[str, Any]], index: int) -> int:
    """Índice logo depois do último descendente do nó `index`."""
    depth = flat[index]["depth"]
    end = index + 1
    while end < len(flat) and flat[end]["depth"] > depth:
        end += 1
    return end


def find_path(flat: list[dict[str, Any]], path: str) -> int:
    for i, n in enumerate(flat):
        if n["path"] == path:
            return i
    return -1


# ---------------- gráfico ----------------
def parse_points(items: list[Any]) -> list[tuple[str, int | float]]:
    """"Rótulo: valor" → (rótulo, número). O valor vem depois do ÚLTIMO ":" (o rótulo pode ter ":"); vírgula decimal é aceita."""
    out: list[tuple[str, int | float]] = []
    for raw in items or []:
        text = str(raw)
        i = text.rfind(":")
        if i < 0:
            continue
        label, value = text[:i].strip(), text[i + 1 :].strip().replace(",", ".")
        if label and _NUMBER.match(value):
            out.append((label, number(value)))
    return out


def format_point(label: Any, value: Any) -> str:
    return f"{one_line(label)}: {format_number(value)}"


# ---------------- propriedades ----------------
def parse_props(items: list[Any]) -> list[tuple[str, Any]]:
    """"nome = valor" → (nome, valor), com o tipo deduzido: true/false, número ou texto."""
    out: list[tuple[str, Any]] = []
    for raw in items or []:
        text = str(raw)
        i = text.find("=")
        if i < 0:
            continue
        name, value = text[:i].strip(), text[i + 1 :].strip()
        if not name:
            continue
        if value.lower() in ("true", "false"):
            out.append((name, value.lower() == "true"))
        elif _NUMBER.match(value) and not re.match(r"^-?0\d", value):
            out.append((name, number(value)))
        else:
            out.append((name, value))
    return out


def format_prop(name: Any, value: Any) -> str:
    if value is True:
        text = "true"
    elif value is False:
        text = "false"
    elif value is None:
        text = ""
    else:
        text = one_line(format_number(value))
    return f"{one_line(name)} = {text}"
