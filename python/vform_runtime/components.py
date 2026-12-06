"""Componentes do formulário vistos pelo script Python: `form.txtNome.value`, `.add_item(...)` etc.

Cada componente guarda um *espelho* das suas propriedades. Ler é local (sem ida e volta à IDE);
escrever atualiza o espelho e acumula uma mudança, enviada à IDE em lote no fim do handler.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any, Callable

if TYPE_CHECKING:
    from .runtime import Runtime

from . import mask as masks  # noqa: E402
from . import validation  # noqa: E402
from .registry import ALIASES, EVENTS, METHODS, SELECTED_ITEM, SPECS, defaults, list_props  # noqa: E402  (tabelas vêm do registro)


def to_camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(part.title() for part in rest)


def to_snake(name: str) -> str:
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()


class TrackedList(list):
    """Lista que avisa quando é alterada (append, remove, atribuição por índice...)."""

    def __init__(self, items: list[Any], on_change: Callable[[list[Any]], None]) -> None:
        super().__init__(items)
        self._on_change = on_change


def _tracked(name: str) -> Callable[..., Any]:
    base = getattr(list, name)

    def method(self: TrackedList, *args: Any, **kwargs: Any) -> Any:
        result = base(self, *args, **kwargs)
        self._on_change(list(self))
        return result

    method.__name__ = name
    return method


for _name in (
    "append", "extend", "insert", "remove", "pop", "clear", "sort", "reverse",
    "__setitem__", "__delitem__", "__iadd__", "__imul__",
):
    setattr(TrackedList, _name, _tracked(_name))


class Event:
    """Argumento opcional dos handlers: `sender` é o componente; o resto depende do evento."""

    def __init__(self, sender: "Component", name: str, args: dict[str, Any]) -> None:
        self.sender = sender
        self.name = name
        self.args = args
        for key, value in args.items():
            if key.isidentifier() and key not in ("sender", "name", "args"):
                setattr(self, key, value)

    def __repr__(self) -> str:
        return f"<Event {self.name} de {self.sender._id} {self.args}>"


class Component:
    """Um componente do formulário. As propriedades dependem do tipo (veja o painel da IDE)."""

    __slots__ = ("_id", "_type", "_props", "_handlers", "_runtime")

    def __init__(self, runtime: "Runtime", comp_id: str, comp_type: str, props: dict[str, Any]) -> None:
        object.__setattr__(self, "_id", comp_id)
        object.__setattr__(self, "_type", comp_type)
        object.__setattr__(self, "_props", dict(props))
        object.__setattr__(self, "_handlers", {})
        object.__setattr__(self, "_runtime", runtime)
        if comp_type == "Accordion" and self._props.get("expandedIndexes") is None:
            self._props["expandedIndexes"] = self._initial_expanded()  # mesma regra de components/accordion.ts

    # ----- identificação -----
    @property
    def id(self) -> str:
        return self._id

    @property
    def type(self) -> str:
        return self._type

    def __repr__(self) -> str:
        return f"<{self._type} {self._id}>"

    # ----- propriedades -----
    def _key(self, name: str) -> str | None:
        """Nome da propriedade no modelo (camelCase) para um nome do script, ou None se não existe."""
        key = to_camel(name)
        if key in self._props:
            return key
        target = ALIASES.get(self._type, {}).get(name)
        if target is not None and target in self._props:
            return target
        return None

    def _names(self) -> list[str]:
        names = [to_snake(k) for k in self._props]
        names.extend(ALIASES.get(self._type, {}))
        if self._type in SELECTED_ITEM:
            names.append("selected_item")
        return sorted(set(names))

    def _unknown(self, name: str) -> AttributeError:
        return AttributeError(
            f"O componente '{self._id}' ({self._type}) não tem '{name}'. "
            f"Disponíveis: {', '.join(self._names())}"
        )

    def __getattr__(self, name: str) -> Any:
        if name.startswith("_"):
            raise AttributeError(name)
        if name.startswith("on_"):
            return self._registrar(name[3:])
        if name == "selected_item" and self._type in SELECTED_ITEM:
            items, index = self._props["items"], self._props["selectedIndex"]
            return items[index] if isinstance(index, int) and 0 <= index < len(items) else None
        key = self._key(name)
        if key is None:
            raise self._unknown(name)
        value = self._props[key]
        if key in list_props(self._type) and isinstance(value, list):
            return TrackedList(value, lambda new, k=key: self._set(k, new))
        return value

    def __setattr__(self, name: str, value: Any) -> None:
        if name == "selected_item" and self._type in SELECTED_ITEM:
            items = self._props["items"]
            self._set("selectedIndex", items.index(value) if value in items else -1)
            return
        key = self._key(name)
        if key is None:
            raise self._unknown(name)
        if key in list_props(self._type) and not isinstance(value, list):
            value = list(value)
        self._set(key, value)

    def _set(self, key: str, value: Any) -> None:
        """Altera o espelho e agenda o envio à IDE (sem enviar nada se o valor não mudou)."""
        previous = self._props.get(key)
        if previous == value:
            return
        self._props[key] = value
        self._runtime.queue_change(self._id, key, value)
        # A barra de progresso avisa quando chega ao fim, mesmo quando é o script que muda o valor.
        if key == "value" and "complete" in EVENTS.get(self._type, ()):
            _, high = self._range()
            is_number = isinstance(value, (int, float)) and not isinstance(value, bool)
            was_below = not isinstance(previous, (int, float)) or isinstance(previous, bool) or previous < high
            if is_number and value >= high and was_below:
                self._runtime.emit(self, "complete", {"value": value})

    def _sync(self, key: str, value: Any) -> None:
        """Valor vindo da IDE (o usuário digitou/clicou): atualiza só o espelho."""
        self._props[key] = value

    # ----- eventos -----
    def _registrar(self, event: str) -> Callable[..., Any]:
        allowed = EVENTS.get(self._type, ())
        if event not in allowed:
            raise AttributeError(
                f"{self._type} '{self._id}' não tem o evento 'on_{event}'. "
                f"Eventos: {', '.join('on_' + e for e in allowed) or '(nenhum)'}"
            )

        def register(fn: Callable[..., Any]) -> Callable[..., Any]:
            self._handlers.setdefault(event, []).append(fn)
            return fn

        return register

    def on(self, event: str, fn: Callable[..., Any] | None = None) -> Callable[..., Any]:
        """`btn.on("click", fn)` ou, como decorador, `@btn.on("click")`."""
        register = self._registrar(event)
        return register(fn) if fn is not None else register

    # ----- API comum (quais tipos têm cada método vem do registro) -----
    def show(self) -> None:
        self._require("show")
        self._set("visible", True)

    def hide(self) -> None:
        self._require("hide")
        self._set("visible", False)

    def set_visible(self, visible: Any) -> None:
        self._require("set_visible")
        self._set("visible", bool(visible))

    def enable(self) -> None:
        self._require("enable")
        self._set("enabled", True)

    def disable(self) -> None:
        self._require("disable")
        self._set("enabled", False)

    def set_enabled(self, enabled: Any) -> None:
        self._require("set_enabled")
        self._set("enabled", bool(enabled))

    def set_tooltip(self, text: Any) -> None:
        self._require("set_tooltip")
        self._set("tooltip", "" if text is None else str(text))

    def _number(self, value: Any, what: str, minimum: float | None = None) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or value in (float("inf"), float("-inf")):
            raise TypeError(f"{what} deve ser um número (recebeu {value!r}).")
        if minimum is not None and value < minimum:
            raise ValueError(f"{what} deve ser pelo menos {minimum} (recebeu {value!r}).")
        return int(value) if float(value).is_integer() else value

    def set_position(self, x: Any, y: Any) -> None:
        self._require("set_position")
        nx, ny = self._number(x, "x"), self._number(y, "y")
        self._set("x", nx)
        self._set("y", ny)

    def set_size(self, width: Any, height: Any) -> None:
        self._require("set_size")
        w, h = self._number(width, "largura", 1), self._number(height, "altura", 1)
        self._set("width", w)
        self._set("height", h)

    def focus(self) -> None:
        self._require("focus")
        self._runtime.flush()  # o que o script já alterou chega antes do pedido de foco
        self._runtime.send({"type": "command", "id": self._id, "name": "focus"})

    def blur(self) -> None:
        self._require("blur")
        self._runtime.flush()
        self._runtime.send({"type": "command", "id": self._id, "name": "blur"})

    def reset(self) -> None:
        """Volta as propriedades aos valores padrão do tipo. Posição, tamanho e ID não mudam."""
        self._require("reset")
        for key, value in defaults(self._type).items():
            self._set(key, value)

    # ----- números (NumericField, Slider, ProgressBar) -----
    def _range(self) -> tuple[float, float]:
        low = self._props.get("minValue", 0)
        high = self._props.get("maxValue", 100)
        low = low if isinstance(low, (int, float)) and not isinstance(low, bool) else 0
        high = high if isinstance(high, (int, float)) and not isinstance(high, bool) else 100
        if self._props.get("allowNegative") is False:
            low = max(0, low)  # "Aceitar negativos" desligado: o mínimo nunca fica abaixo de zero
        return low, max(low, high)

    def _set_number(self, value: float) -> None:
        low, high = self._range()
        value = min(high, max(low, value))
        decimals = self._props.get("decimals")
        if isinstance(decimals, int) and not isinstance(decimals, bool):
            value = round(value, max(0, min(6, decimals)))
        elif isinstance(value, float):
            value = round(value, 6)  # sem "0.30000000000000004"
        self._set("value", int(value) if float(value).is_integer() else value)

    def _current(self) -> float:
        value = self._props.get("value", 0)
        return value if isinstance(value, (int, float)) and not isinstance(value, bool) else 0

    def _amount(self, amount: Any) -> float:
        if amount is None:
            step = self._props.get("step", 1)
            return step if isinstance(step, (int, float)) and not isinstance(step, bool) and step > 0 else 1
        return self._number(amount, "quanto")

    def increment(self, amount: Any = None) -> None:
        self._require("increment")
        self._set_number(self._current() + self._amount(amount))

    def decrement(self, amount: Any = None) -> None:
        self._require("decrement")
        self._set_number(self._current() - self._amount(amount))

    def set_range(self, minimum: Any, maximum: Any) -> None:
        self._require("set_range")
        low, high = self._number(minimum, "mínimo"), self._number(maximum, "máximo")
        if low > high:
            raise ValueError(f"o mínimo ({low}) não pode ser maior que o máximo ({high}).")
        self._set("minValue", low)
        self._set("maxValue", high)
        self._set_number(self._current())  # o valor atual passa a caber na faixa nova

    # ----- liga/desliga (ToggleSwitch) -----
    def toggle(self, index: Any = None) -> None:
        """Interruptor: liga/desliga. Card e GroupBox: recolhe/expande. Accordion: abre/fecha a seção `index`."""
        self._require("toggle")
        if self._type == "Accordion":
            i = self._section(index)
            self._accordion(i, i not in self._expanded())
            return
        key = "checked" if "checked" in self._props else "collapsed"
        self._set(key, not bool(self._props.get(key)))

    # ----- recolher/expandir (Card, GroupBox, Accordion) -----
    def collapse(self, index: Any = None) -> None:
        self._require("collapse")
        if self._type == "Accordion":
            self._accordion(self._section(index), False)
        else:
            self._set("collapsed", True)

    def expand(self, index: Any = None) -> None:
        self._require("expand")
        if self._type == "Accordion":
            self._accordion(self._section(index), True)
        else:
            self._set("collapsed", False)

    def expand_all(self) -> None:
        self._require("expand_all")
        if self._props.get("allowMultiple") is not True:
            raise ValueError(f"'{self._id}' só deixa uma seção aberta por vez: ligue \"Permitir várias abertas\" para usar expand_all().")
        self._set("expandedIndexes", list(range(len(self._props.get("sections", [])))))

    def collapse_all(self) -> None:
        self._require("collapse_all")
        self._set("expandedIndexes", [])

    # ----- Accordion: seções abertas -----
    def _initial_expanded(self) -> list[int]:
        count = len(self._props.get("sections") or [])
        mode = self._props.get("defaultExpanded")
        if count == 0 or mode == "none":
            return []
        if mode == "all" and self._props.get("allowMultiple") is True:
            return list(range(count))
        return [0]

    def _expanded(self) -> list[int]:
        count = len(self._props.get("sections") or [])
        raw = self._props.get("expandedIndexes")
        if not isinstance(raw, list):
            return self._initial_expanded()
        return sorted({i for i in raw if isinstance(i, int) and not isinstance(i, bool) and 0 <= i < count})

    def _section(self, index: Any) -> int:
        count = len(self._props.get("sections") or [])
        if isinstance(index, bool) or not isinstance(index, int):
            raise TypeError(f"o número da seção deve ser um inteiro (recebeu {index!r}).")
        if not 0 <= index < count:
            raise IndexError(f"'{self._id}' não tem a seção {index}: ela vai de 0 a {count - 1}.")
        return index

    def _accordion(self, index: int, open_it: bool) -> None:
        now = self._expanded()
        if not open_it:
            new = [i for i in now if i != index]
        elif self._props.get("allowMultiple") is True:
            new = sorted({*now, index})
        else:
            new = [index]
        self._set("expandedIndexes", new)

    # ----- barra de progresso -----
    def start_indeterminate(self) -> None:
        self._require("start_indeterminate")
        self._set("indeterminate", True)

    def stop_indeterminate(self) -> None:
        self._require("stop_indeterminate")
        self._set("indeterminate", False)

    def turn_on(self) -> None:
        self._require("turn_on")
        self._set("checked", True)

    def turn_off(self) -> None:
        self._require("turn_off")
        self._set("checked", False)

    # ----- data, senha e link -----
    def set_today(self) -> None:
        self._require("set_today")
        import datetime

        self._set("value", datetime.date.today().isoformat())

    def show_password(self) -> None:
        self._require("show_password")
        self._set("revealed", True)

    def hide_password(self) -> None:
        self._require("hide_password")
        self._set("revealed", False)

    def open(self) -> None:
        """Abre o endereço do link no navegador. A IDE só aceita http, https e mailto."""
        self._require("open")
        self._runtime.flush()
        if self._type == "FilePicker":
            self._runtime.send({"type": "command", "id": self._id, "name": "pick_file"})  # a janela de escolha é do Electron
        else:
            self._runtime.send({"type": "open_url", "url": str(self._props.get("url", ""))})

    # ----- validação nativa (só nos tipos que o registro marca com `validates`) -----
    def _validates(self) -> bool:
        return bool(SPECS.get(self._type, {}).get("validates"))

    def _rule_error(self) -> str | None:
        return validation.check(self._type, self._props)

    def validate(self) -> bool:
        """Confere as regras, mostra o erro junto do campo e devolve True se está tudo certo."""
        self._require("validate")
        message = self._rule_error()
        self._set("error", message or "")
        if message:
            self._runtime.emit(self, "invalid", {"message": message})
        return message is None

    def is_valid(self) -> bool:
        """Diz se o campo passa nas regras, sem mostrar nem apagar nenhum erro."""
        self._require("is_valid")
        return self._rule_error() is None

    def set_error(self, message: Any) -> None:
        self._require("set_error")
        self._set("error", "" if message is None else str(message))

    def clear_error(self) -> None:
        self._require("clear_error")
        self._set("error", "")

    def set_required(self, required: Any) -> None:
        self._require("set_required")
        self._set("required", bool(required))

    # ----- horário, data e hora -----
    _TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

    def set_time(self, value: Any) -> None:
        self._require("set_time")
        import datetime

        text = value.strftime("%H:%M") if isinstance(value, (datetime.time, datetime.datetime)) else str(value)
        if self._TIME.match(text) is None:
            raise ValueError(f"horário inválido {value!r}: use o formato HH:MM (ex.: \"08:30\").")
        self._set("value", text)

    def set_datetime(self, value: Any) -> None:
        self._require("set_datetime")
        import datetime

        if isinstance(value, datetime.datetime):
            moment = value
        else:
            try:
                moment = datetime.datetime.fromisoformat(str(value).strip().replace(" ", "T", 1))
            except ValueError:
                raise ValueError(f"data e hora inválidas {value!r}: use AAAA-MM-DD HH:MM.") from None
        self._set("value", moment.strftime("%Y-%m-%dT%H:%M"))

    def set_now(self) -> None:
        self._require("set_now")
        import datetime

        now = datetime.datetime.now()  # sempre o horário local, sem fuso
        self._set("value", now.strftime("%H:%M") if self._type == "TimePicker" else now.strftime("%Y-%m-%dT%H:%M"))

    # ----- máscara -----
    def set_mask(self, mask: Any) -> None:
        self._require("set_mask")
        text = "" if mask is None else str(mask)
        if len(text) > masks.MAX_MASK_CHARS:
            raise ValueError(f"máscara longa demais (máximo {masks.MAX_MASK_CHARS} caracteres).")
        self._set("mask", text)
        self._set("value", masks.format_value(text, str(self._props.get("value", ""))))

    def set_value(self, text: Any) -> None:
        self._require("set_value")
        self._set("value", masks.format_value(str(self._props.get("mask", "")), "" if text is None else str(text)))

    def get_raw_value(self) -> str:
        self._require("get_raw_value")
        return masks.raw_value(str(self._props.get("mask", "")), str(self._props.get("value", "")))

    # ----- seleção múltipla -----
    def _chosen(self) -> list[Any]:
        return list(self._props.get("selectedItems") or [])

    def _limit(self) -> int:
        limit = self._props.get("maxSelections")
        return int(limit) if isinstance(limit, (int, float)) and not isinstance(limit, bool) and limit > 0 else 0

    def select(self, item: Any) -> None:
        self._require("select")
        if item not in self._props.get("items", []):
            raise ValueError(f"'{item}' não está na lista de '{self._id}'.")
        chosen = self._chosen()
        if item in chosen:
            return
        if self._limit() and len(chosen) >= self._limit():
            raise ValueError(f"'{self._id}' aceita no máximo {self._limit()} escolha(s).")
        self._set("selectedItems", [*chosen, item])

    def deselect(self, item: Any) -> None:
        self._require("deselect")
        self._set("selectedItems", [i for i in self._chosen() if i != item])

    def select_all(self) -> None:
        self._require("select_all")
        items = list(self._props.get("items", []))
        self._set("selectedItems", items[: self._limit()] if self._limit() else items)

    def clear_selection(self) -> None:
        self._require("clear_selection")
        self._set("selectedItems", [])

    def select_item(self, item: Any) -> None:
        self._require("select_item")
        items = list(self._props.get("items", []))
        if item not in items:
            raise ValueError(f"'{item}' não está na lista de '{self._id}'.")
        self._set("selectedIndex", items.index(item))

    # ----- cor -----
    _HEX = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")

    def set_color(self, value: Any) -> None:
        self._require("set_color")
        text = str(value).strip()
        if self._HEX.match(text) is None:
            raise ValueError(f"cor inválida {value!r}: use #rgb ou #rrggbb.")
        if len(text) == 4:
            text = "#" + "".join(ch * 2 for ch in text[1:])
        self._set("value", text.lower())

    def get_rgb(self) -> tuple[int, int, int]:
        self._require("get_rgb")
        text = str(self._props.get("value", "#000000"))
        if self._HEX.match(text) is None:
            return (0, 0, 0)
        if len(text) == 4:
            text = "#" + "".join(ch * 2 for ch in text[1:])
        return (int(text[1:3], 16), int(text[3:5], 16), int(text[5:7], 16))

    # ----- arquivos -----
    def get_paths(self) -> list[str]:
        self._require("get_paths")
        return [str(p) for p in self._props.get("paths", [])]

    def get_path(self) -> str:
        self._require("get_path")
        paths = self._props.get("paths", [])
        return str(paths[0]) if paths else ""

    def exists(self) -> bool:
        self._require("exists")
        import os

        path = self.get_path()
        return bool(path) and os.path.exists(path)

    # ----- rolagem (ScrollArea) -----
    def scroll_to(self, x: Any, y: Any) -> None:
        self._require("scroll_to")
        nx, ny = self._number(x, "x", 0), self._number(y, "y", 0)
        self._runtime.flush()
        self._runtime.send({"type": "command", "id": self._id, "name": "scroll", "x": nx, "y": ny})

    def scroll_to_top(self) -> None:
        self._require("scroll_to_top")
        self.scroll_to(self._props.get("scrollX", 0) or 0, 0)

    def scroll_to_bottom(self) -> None:
        self._require("scroll_to_bottom")
        self.scroll_to(self._props.get("scrollX", 0) or 0, 10_000_000)  # a janela limita ao fim do conteúdo

    # ----- métodos de listas (ComboBox, ListBox, RadioGroup, Tabs, Table) -----
    def _require(self, method: str) -> None:
        """O registro diz quais métodos cada tipo tem: os outros dão um erro claro."""
        if method not in METHODS.get(self._type, frozenset()):
            available = ", ".join(sorted(METHODS.get(self._type, frozenset()))) or "(nenhum)"
            raise AttributeError(f"{self._type} '{self._id}' não tem o método '{method}'. Métodos: {available}")

    def _items_key(self) -> str:
        for key in ("items", "tabs", "rows"):
            if key in self._props:
                return key
        raise AttributeError(f"{self._type} '{self._id}' não tem lista de itens.")

    def add_item(self, item: Any) -> None:
        self._require("add_item")
        key = self._items_key()
        self._set(key, [*self._props[key], item])

    def add_row(self, row: list[Any]) -> None:
        self._require("add_row")
        self._set("rows", [*self._props["rows"], list(row)])

    def remove_item(self, item: Any) -> None:
        """Remove o primeiro item igual a `item` (use `remove_at` para remover por posição)."""
        self._require("remove_item")
        key = self._items_key()
        items = list(self._props[key])
        if item not in items:
            raise ValueError(f"'{item}' não está na lista de '{self._id}'.")
        index = items.index(item)
        items.pop(index)
        self._set(key, items)
        self._fix_selection(index)

    def remove_at(self, index: int) -> None:
        self._require("remove_at")
        key = self._items_key()
        items = list(self._props[key])
        items.pop(index)  # IndexError natural se fora da faixa
        self._set(key, items)
        self._fix_selection(index if index >= 0 else len(items) + 1 + index)

    def clear(self) -> None:
        """Listas e tabelas: remove todos os itens. Campos: esvazia o valor."""
        self._require("clear")
        if "selectedItems" in self._props:
            self._set("selectedItems", [])
        if "paths" in self._props:
            self._set("paths", [])
        if not any(k in self._props for k in ("items", "tabs", "rows")):
            self._set("value", "")
            return
        key = self._items_key()
        self._set(key, [])
        if "selectedIndex" in self._props:
            self._set("selectedIndex", -1)

    def _fix_selection(self, removed_index: int) -> None:
        if "selectedItems" in self._props:  # MultiSelect: quem saiu da lista também sai das escolhas
            left = [i for i in self._props["selectedItems"] if i in self._props.get("items", [])]
            self._set("selectedItems", left)
        if "selectedIndex" not in self._props:
            return
        selected = self._props["selectedIndex"]
        if selected == removed_index:
            self._set("selectedIndex", -1)
        elif isinstance(selected, int) and selected > removed_index:
            self._set("selectedIndex", selected - 1)
