"""Visão de dados da grade (ordenar, filtrar, paginar) e exportação CSV.

Mesma lógica de src/renderer/src/components/dataview.ts; os dois são testados com tests/fixtures/dataview_vectors.json.
"""

from __future__ import annotations

import csv
import os
from typing import Any

# Textos que começam assim viram fórmula no Excel: ganham um apóstrofo na exportação.
_FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


def cell_text(value: Any) -> str:
    if value is None:
        return ""
    if value is True:
        return "sim"
    if value is False:
        return "não"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value


def _empty(value: Any) -> bool:
    return value is None or value == ""


def _key(value: Any) -> tuple[int, Any]:
    return (0, value) if _is_number(value) else (1, cell_text(value).lower())


def view_indexes(rows: list[list[Any]], sort_column: int = -1, descending: bool = False, filters: dict[str, str] | None = None) -> list[int]:
    """Índices (nos dados) das linhas que passam nos filtros, na ordem pedida. Vazios ficam sempre no fim."""
    wanted = [(k, str(v).lower()) for k, v in (filters or {}).items() if str(v) != ""]

    def passes(row: list[Any]) -> bool:
        for col, needle in wanted:
            if col == "*":
                if not any(needle in cell_text(c).lower() for c in row):
                    return False
            else:
                try:
                    cell = row[int(col)]
                except (ValueError, IndexError):
                    return False
                if needle not in cell_text(cell).lower():
                    return False
        return True

    kept = [i for i, row in enumerate(rows) if passes(row)]
    if not 0 <= sort_column < max((len(r) for r in rows), default=0):
        return kept

    def cell(i: int) -> Any:
        row = rows[i]
        return row[sort_column] if sort_column < len(row) else None

    full = [i for i in kept if not _empty(cell(i))]
    blank = [i for i in kept if _empty(cell(i))]
    full.sort(key=lambda i: _key(cell(i)), reverse=descending)  # sort estável: iguais mantêm a ordem dos dados
    return full + blank


def page_count(total: int, size: int) -> int:
    return max(1, -(-total // max(1, size)))


def safe_cell(value: Any) -> str:
    text = cell_text(value)
    return "'" + text if text.startswith(_FORMULA_START) else text


def write_csv(path: str, header: list[str] | None, rows: list[list[Any]]) -> int:
    """Grava um CSV (UTF-8 com BOM, para o Excel acertar os acentos) e devolve quantas linhas de dados escreveu."""
    if not isinstance(path, str) or not path.strip():
        raise ValueError("informe o caminho do arquivo (ex.: \"dados.csv\").")
    folder = os.path.dirname(os.path.abspath(path))
    if not os.path.isdir(folder):
        raise ValueError(f"a pasta '{folder}' não existe.")
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        out = csv.writer(f, delimiter=";")  # ";" é o separador que o Excel em português espera
        if header is not None:
            out.writerow([safe_cell(h) for h in header])
        for row in rows:
            out.writerow([safe_cell(c) for c in row])
    return len(rows)
