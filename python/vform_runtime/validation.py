"""Regras de validação dos campos. Só regras explícitas e declaradas no registro: nenhum código vindo do
arquivo do formulário é executado (o `pattern` é uma expressão regular, nunca uma expressão Python).
"""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

from . import mask as masks

# Limites que protegem o runtime de uma expressão regular lenta ou de um texto gigante.
MAX_PATTERN_CHARS = 200
MAX_CHECKED_CHARS = 10_000

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
_INTEGER = re.compile(r"^[+-]?\d+$")
_NUMBER = re.compile(r"^[+-]?(\d+([.,]\d*)?|[.,]\d+)$")
_DIGITS = re.compile(r"^\d+$")


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def _rule_error(rule: str, text: str) -> bool:
    """True se `text` NÃO obedece à regra pronta."""
    if rule == "email":
        return _EMAIL.match(text) is None
    if rule == "url":
        parsed = urlparse(text)
        return parsed.scheme not in ("http", "https") or not parsed.netloc
    if rule == "integer":
        return _INTEGER.match(text) is None
    if rule == "number":
        return _NUMBER.match(text) is None
    if rule == "digits":
        return _DIGITS.match(text) is None
    return False


_RULE_MESSAGE = {
    "email": "Digite um e-mail válido.",
    "url": "Digite um endereço válido (começando com http:// ou https://).",
    "integer": "Digite um número inteiro.",
    "number": "Digite um número.",
    "digits": "Use apenas dígitos (0 a 9).",
}


# Tipos com valor ISO comparável como texto: (propriedade mínima, máxima, como a mensagem chama o valor).
_RANGES = {
    "DatePicker": ("minDate", "maxDate", "A data"),
    "TimePicker": ("minTime", "maxTime", "O horário"),
    "DateTimePicker": ("minDateTime", "maxDateTime", "A data e hora"),
}


def _number(value: Any, default: int = 0) -> int:
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value == value else default


def check(comp_type: str, props: dict[str, Any]) -> str | None:
    """Mensagem do primeiro problema encontrado no componente, ou None se está tudo certo.

    Se o formulário define `errorMessage`, ela substitui o texto padrão de qualquer falha.
    """
    message = _check(comp_type, props)
    if message is None:
        return None
    custom = props.get("errorMessage")
    return custom.strip() if isinstance(custom, str) and custom.strip() else message


def _check(comp_type: str, props: dict[str, Any]) -> str | None:
    required = props.get("required") is True

    if comp_type == "CheckBox":
        return "Marque esta opção para continuar." if required and props.get("checked") is not True else None

    if comp_type == "MultiSelect":
        chosen = props.get("selectedItems") or []
        return "Selecione ao menos uma opção." if required and len(chosen) == 0 else None

    if comp_type == "FilePicker":
        chosen = props.get("paths") or ([props["value"]] if props.get("value") else [])
        return "Escolha um arquivo." if required and len(chosen) == 0 else None

    if comp_type in ("ComboBox", "RadioGroup"):
        index = props.get("selectedIndex")
        items = props.get("items") or []
        chosen = isinstance(index, int) and not isinstance(index, bool) and 0 <= index < len(items)
        return "Selecione uma opção." if required and not chosen else None

    text = _text(props.get("value"))
    if text.strip() == "":
        return "Este campo é obrigatório." if required else None  # vazio e opcional: nada mais a conferir

    if comp_type in _RANGES:
        low_key, high_key, noun = _RANGES[comp_type]
        low, high = _text(props.get(low_key)), _text(props.get(high_key))
        if low and text < low:
            return f"{noun} deve ser {low} ou depois."
        if high and text > high:
            return f"{noun} deve ser {high} ou antes."
        return None

    if comp_type == "MaskedField":
        mask = _text(props.get("mask"))
        if mask and not masks.is_complete(mask, text):
            return "Preencha todo o formato pedido."

    if len(text) > MAX_CHECKED_CHARS:
        return f"Texto longo demais (mais de {MAX_CHECKED_CHARS} caracteres)."
    minimum, maximum = _number(props.get("minLength")), _number(props.get("maxLength"))
    if minimum > 0 and len(text) < minimum:
        return f"Digite pelo menos {minimum} caracteres."
    if maximum > 0 and len(text) > maximum:
        return f"Digite no máximo {maximum} caracteres."
    rule = _text(props.get("validation"))
    if rule in _RULE_MESSAGE and _rule_error(rule, text):
        return _RULE_MESSAGE[rule]
    pattern = _text(props.get("pattern"))
    if pattern:
        if len(pattern) > MAX_PATTERN_CHARS:
            return "O padrão de validação é longo demais."
        try:
            if re.fullmatch(pattern, text) is None:
                return "O formato não é o esperado."
        except re.error:
            return "O padrão de validação do campo é inválido."
    return None
