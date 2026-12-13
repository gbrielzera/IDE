"""Componentes do formulário vistos pelo script Python: `form.txtNome.value`, `.add_item(...)` etc.

Cada componente guarda um *espelho* das suas propriedades. Ler é local (sem ida e volta à IDE);
escrever atualiza o espelho e acumula uma mudança, enviada à IDE em lote no fim do handler.
"""

from __future__ import annotations

import copy
import re
from typing import TYPE_CHECKING, Any, Callable

if TYPE_CHECKING:
    from .runtime import Runtime

from . import dataview  # noqa: E402
from . import richtext, structures  # noqa: E402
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


# O que a janela mede do arquivo ou da página em uso: o reset() só zera se o arquivo/endereço voltar a ser outro.
_MEASURED = {
    "PdfViewer": ("pageCount",),
    "AudioPlayer": ("duration", "currentTime", "playing"),
    "VideoPlayer": ("duration", "currentTime", "playing"),
    "WebView": ("currentUrl", "title"),
}

_MEDIA_SOURCE_TYPES = {"Image", "ImageViewer", "AudioPlayer", "VideoPlayer", "PdfViewer"}


class _CallableStr(str):
    """Texto que também pode ser chamado: `form.iv.fit` é o ajuste ("fit", "fill"...) e `form.iv.fit()` ajusta à área."""

    _method: Any = None

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        return self._method(*args, **kwargs)


class _DualFit:
    def __get__(self, obj: "Component | None", owner: Any = None) -> Any:
        if obj is None:
            return self
        if "fit" in obj._props:
            value = _CallableStr(str(obj._props["fit"]))
            value._method = obj._fit
            return value
        return obj._fit


class _DualError:
    """`error` é a mensagem de erro dos campos com validação (texto) e o método `error(texto)` do LogViewer."""

    def __get__(self, obj: "Component | None", owner: Any = None) -> Any:
        if obj is None:
            return self
        if "error" in obj._props:
            return obj._props["error"]
        return obj._log_error


class Component:
    """Um componente do formulário. As propriedades dependem do tipo (veja o painel da IDE)."""

    __slots__ = ("_id", "_type", "_props", "_handlers", "_runtime", "_initial")

    def __init__(self, runtime: "Runtime", comp_id: str, comp_type: str, props: dict[str, Any]) -> None:
        object.__setattr__(self, "_id", comp_id)
        object.__setattr__(self, "_type", comp_type)
        object.__setattr__(self, "_props", dict(props))
        object.__setattr__(self, "_handlers", {})
        object.__setattr__(self, "_runtime", runtime)
        if comp_type == "TreeView" and self._props.get("expandedPaths") is None:
            self._props["expandedPaths"] = self._initial_paths()  # mesma regra de components/structures.ts
        if comp_type == "Accordion" and self._props.get("expandedIndexes") is None:
            self._props["expandedIndexes"] = self._initial_expanded()  # mesma regra de components/accordion.ts
        object.__setattr__(self, "_initial", copy.deepcopy(self._props))  # como foi desenhado: é para onde o reset() volta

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
        if key == "source" and self._type in _MEDIA_SOURCE_TYPES:
            self._allow_media(value)  # o script escolheu este arquivo: a IDE pode mostrá-lo (veja src/main/media.ts)
        elif key == "images" and self._type == "ImageGallery":
            self._allow_media([v for v in (value if isinstance(value, list) else []) if v not in (self._props.get("images") or [])])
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
        """Volta as propriedades a como foram desenhadas no formulário. Posição, tamanho e ID não mudam."""
        self._require("reset")
        origin = "url" if self._type == "WebView" else "source"
        same_origin = self._props.get(origin) == self._initial.get(origin)
        for key, default in defaults(self._type).items():
            if same_origin and key in _MEASURED.get(self._type, ()):
                continue
            self._set(key, copy.deepcopy(self._initial.get(key, default)))
        if self._type == "FileList":
            self._refresh_infos()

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
        if self._type == "TreeView":
            self._tree_set(self._node_path(index), self._node_path(index) not in self._paths())
            return
        if self._type == "Accordion":
            i = self._section(index)
            self._accordion(i, i not in self._expanded())
            return
        key = "checked" if "checked" in self._props else "collapsed"
        self._set(key, not bool(self._props.get(key)))

    # ----- recolher/expandir (Card, GroupBox, Accordion) -----
    def collapse(self, index: Any = None) -> None:
        self._require("collapse")
        if self._type == "TreeView":
            self._tree_set(self._node_path(index), False)
        elif self._type == "Accordion":
            self._accordion(self._section(index), False)
        else:
            self._set("collapsed", True)

    def expand(self, index: Any = None) -> None:
        self._require("expand")
        if self._type == "TreeView":
            self._tree_set(self._node_path(index), True)
        elif self._type == "Accordion":
            self._accordion(self._section(index), True)
        else:
            self._set("collapsed", False)

    def expand_all(self) -> None:
        self._require("expand_all")
        if self._type == "TreeView":
            self._set("expandedPaths", [n["path"] for n in self._tree() if n["has_children"]])
            return
        if self._props.get("allowMultiple") is not True:
            raise ValueError(f"'{self._id}' só deixa uma seção aberta por vez: ligue \"Permitir várias abertas\" para usar expand_all().")
        self._set("expandedIndexes", list(range(len(self._props.get("sections", [])))))

    def collapse_all(self) -> None:
        self._require("collapse_all")
        self._set("expandedPaths" if self._type == "TreeView" else "expandedIndexes", [])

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

    def open(self, path: Any = None) -> None:
        """Link: abre o endereço no navegador (a IDE só aceita http, https e mailto). FilePicker: abre a janela de arquivos.
        PdfViewer: open(caminho) mostra aquele PDF."""
        self._require("open")
        if self._type == "PdfViewer":
            self.set_source(path)
            return
        if self._type == "WebView":
            self._set("url", self._path(path, "o endereço da página"))
            return
        if path is not None:
            raise TypeError(f"{self._type} '{self._id}' não recebe um caminho em open().")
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

    def set_value(self, *args: Any) -> None:
        self._require("set_value")
        if self._type == "PropertyGrid":
            if len(args) != 2:
                raise TypeError("set_value(nome, valor) precisa do nome e do valor.")
            self._put_prop(args[0], args[1])
            return
        if len(args) != 1:
            raise TypeError("set_value(texto) recebe um único valor.")
        if self._type == "CodeEditor":
            self._set("value", "" if args[0] is None else str(args[0]))
            return
        text = args[0]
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
        if self._type == "TreeView":
            self._select_node(item)
            return
        if self._type == "ImageGallery":
            images = self._props.get("images", [])
            if isinstance(item, bool) or not isinstance(item, int) or not 0 <= item < len(images):
                raise IndexError(f"'{self._id}' não tem a imagem {item!r}: ela vai de 0 a {len(images) - 1}.")
            self._set("selectedIndex", item)
            return
        if self._type == "ListView":  # ListView: pelo número do item
            items = self._props.get("items", [])
            if isinstance(item, bool) or not isinstance(item, int) or not 0 <= item < len(items):
                raise IndexError(f"'{self._id}' não tem o item {item!r}: ele vai de 0 a {len(items) - 1}.")
            multiple = self._props.get("selectionMode") == "multiple"
            self._set("selectedIndex", item)
            self._set("selectedIndexes", sorted({*self._props.get("selectedIndexes", []), item}) if multiple else [item])
            return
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

    error = _DualError()
    fit = _DualFit()

    # ----- grade de dados (DataGrid) -----
    MAX_DATA_CHARS = 3_000_000  # acima disso a mensagem para a IDE não cabe (veja PROTOCOL.md)

    def _rows(self) -> list[list[Any]]:
        return [list(r) if isinstance(r, (list, tuple)) else [r] for r in (self._props.get("rows") or [])]

    def _row_index(self, index: Any) -> int:
        count = len(self._props.get("rows") or [])
        if isinstance(index, bool) or not isinstance(index, int):
            raise TypeError(f"o número da linha deve ser um inteiro (recebeu {index!r}).")
        if not 0 <= index < count:
            raise IndexError(f"'{self._id}' não tem a linha {index}: ela vai de 0 a {count - 1}." if count else f"'{self._id}' não tem linhas.")
        return index

    def _column_index(self, column: Any) -> int:
        columns = [str(c) for c in (self._props.get("columns") or [])]
        if isinstance(column, str):
            if column not in columns:
                raise ValueError(f"não há a coluna '{column}'. Colunas: {', '.join(columns)}.")
            return columns.index(column)
        if isinstance(column, bool) or not isinstance(column, int) or not 0 <= column < len(columns):
            raise IndexError(f"coluna inválida {column!r}: use o número (0 a {len(columns) - 1}) ou o título.")
        return column

    def set_data(self, rows: Any) -> None:
        self._require("set_data")
        if self._type == "Chart":
            self._set("data", self._points(rows))
            return
        import json

        try:
            data = [list(r) if isinstance(r, (list, tuple)) else [r] for r in rows]
        except TypeError:
            raise TypeError("set_data espera uma lista de linhas (cada linha é uma lista de valores).") from None
        if len(json.dumps(data, default=str)) > self.MAX_DATA_CHARS:
            raise ValueError("dados demais para uma grade (mais de ~3 MB): filtre antes ou envie só uma parte.")
        self._set("rows", data)
        self._set("selectedIndexes", [])
        self._set("page", 0)

    def update_row(self, index: Any, row: Any) -> None:
        self._require("update_row")
        i = self._row_index(index)
        rows = self._rows()
        rows[i] = list(row)
        self._set("rows", rows)

    def remove_row(self, index: Any) -> None:
        self._require("remove_row")
        i = self._row_index(index)
        rows = self._rows()
        del rows[i]
        self._set("rows", rows)
        # As linhas depois da removida sobem uma posição; a removida sai da seleção.
        chosen = [j - 1 if j > i else j for j in self._props.get("selectedIndexes", []) if j != i]
        self._set("selectedIndexes", chosen)

    def get_row(self, index: Any) -> list[Any]:
        self._require("get_row")
        return self._rows()[self._row_index(index)]

    def get_cell(self, row: Any, column: Any) -> Any:
        self._require("get_cell")
        r = self._rows()[self._row_index(row)]
        c = self._column_index(column)
        return r[c] if c < len(r) else None

    def set_cell(self, row: Any, column: Any, value: Any) -> None:
        self._require("set_cell")
        i, c = self._row_index(row), self._column_index(column)
        rows = self._rows()
        rows[i] = rows[i] + [None] * (c + 1 - len(rows[i]))
        rows[i][c] = value
        self._set("rows", rows)

    def sort_by(self, column: Any, descending: Any = False) -> None:
        self._require("sort_by")
        self._set("sortColumn", self._column_index(column))
        self._set("sortDescending", bool(descending))
        self._set("page", 0)

    def filter(self, column: Any, text: Any) -> None:
        self._require("filter")
        key = "*" if column is None else str(self._column_index(column))
        filters = dict(self._props.get("filters") or {})
        value = "" if text is None else str(text)
        if value == "":
            filters.pop(key, None)
        else:
            filters[key] = value
        self._set("filters", filters)
        self._set("page", 0)

    def clear_filters(self) -> None:
        self._require("clear_filters")
        self._set("filters", {})
        self._set("page", 0)

    def _view(self) -> list[int]:
        return dataview.view_indexes(self._rows(), int(self._props.get("sortColumn", -1)), bool(self._props.get("sortDescending")), dict(self._props.get("filters") or {}))

    def get_visible_data(self) -> list[list[Any]]:
        self._require("get_visible_data")
        rows = self._rows()
        return [rows[i] for i in self._view()]

    def select_row(self, index: Any) -> None:
        self._require("select_row")
        self._set("selectedIndexes", [] if index is None else [self._row_index(index)])

    def get_selected_rows(self) -> list[int]:
        self._require("get_selected_rows")
        count = len(self._props.get("rows") or [])
        return [i for i in self._props.get("selectedIndexes", []) if isinstance(i, int) and 0 <= i < count]

    def get_selected_data(self) -> list[list[Any]]:
        self._require("get_selected_data")
        rows = self._rows()
        return [rows[i] for i in self.get_selected_rows()]

    def get_page_count(self) -> int:
        self._require("get_page_count")
        if self._type == "PdfViewer":
            n = self._props.get("pageCount", 0)
            return int(n) if isinstance(n, (int, float)) and not isinstance(n, bool) else 0
        if self._props.get("pagination") is not True:
            return 1
        return dataview.page_count(len(self._view()), int(self._props.get("pageSize", 20) or 20))

    def set_page(self, page: Any) -> None:
        self._require("set_page")
        if isinstance(page, bool) or not isinstance(page, int):
            raise TypeError(f"o número da página deve ser um inteiro (recebeu {page!r}).")
        last = self.get_page_count() - 1
        if not 0 <= page <= last:
            raise IndexError(f"'{self._id}' não tem a página {page}: ela vai de 0 a {last}.")
        self._set("page", page)

    def export_csv(self, path: Any, everything: Any = False) -> int:
        self._require("export_csv")
        rows = self._rows() if everything else [self._rows()[i] for i in self._view()]
        return dataview.write_csv(path, [str(c) for c in (self._props.get("columns") or [])], rows)

    # ----- lista com detalhe (ListView) -----
    def set_items(self, items: Any) -> None:
        self._require("set_items")
        data = [str(i) for i in items]
        self._set("items", data)
        self._set("selectedIndex", -1)
        self._set("selectedIndexes", [])

    def get_selected_item(self) -> Any:
        self._require("get_selected_item")
        items, index = self._props.get("items", []), self._props.get("selectedIndex", -1)
        return items[index] if isinstance(index, int) and 0 <= index < len(items) else None

    def refresh(self) -> None:
        self._require("refresh")
        if self._type == "FileList":
            self._refresh_infos()
        self._runtime.flush()

    # ----- WebView (a página de verdade fica no processo principal, isolada) -----
    def _web(self, action: str) -> None:
        self._runtime.send({"type": "command", "id": self._id, "name": "web", "action": action})

    def go_back(self) -> None:
        self._require("go_back")
        self._web("back")

    def go_forward(self) -> None:
        self._require("go_forward")
        self._web("forward")

    def reload(self) -> None:
        self._require("reload")
        self._web("reload")

    def stop_loading(self) -> None:
        self._require("stop_loading")
        self._web("stop")

    def get_url(self) -> str:
        self._require("get_url")
        return str(self._props.get("currentUrl", ""))

    def get_title(self) -> str:
        self._require("get_title")
        return str(self._props.get("title", ""))

    def export_image(self, path: Any) -> None:
        self._require("export_image")
        import os

        text = self._path(path, "o caminho da imagem")
        if not text.lower().endswith(".png"):
            raise ValueError("o arquivo da imagem deve terminar em .png.")
        if os.path.isabs(text):
            self._runtime.send({"type": "allow_path", "path": text})  # o script escolheu este arquivo
        self._runtime.send({"type": "command", "id": self._id, "name": "export_image", "path": text})

    # ----- registro de mensagens (LogViewer) -----
    _LEVELS = ("info", "warning", "error")

    def append(self, text: Any, level: Any = "info") -> None:
        self._require("append")
        import datetime

        if level not in self._LEVELS:
            raise ValueError(f"nível inválido {level!r}: use info, warning ou error.")
        now = datetime.datetime.now()
        entry = {"time": now.strftime("%H:%M:%S"), "at": now.isoformat(timespec="seconds"), "level": level, "text": str(text)}
        limit = max(10, int(self._props.get("maxEntries", 500) or 500))
        self._set("entries", [*(self._props.get("entries") or []), entry][-limit:])

    def info(self, text: Any) -> None:
        self._require("info")
        self.append(text, "info")

    def warning(self, text: Any) -> None:
        self._require("warning")
        self.append(text, "warning")

    def _log_error(self, text: Any) -> None:
        self._require("error")
        self.append(text, "error")

    def filter_level(self, level: Any) -> None:
        self._require("filter_level")
        if level not in ("all", *self._LEVELS):
            raise ValueError(f"nível inválido {level!r}: use all, info, warning ou error.")
        self._set("filterLevel", level)

    def scroll_to_end(self) -> None:
        self._require("scroll_to_end")
        self._runtime.flush()
        self._runtime.send({"type": "command", "id": self._id, "name": "scroll", "x": 0, "y": 10_000_000})

    def export(self, path: Any) -> int:
        self._require("export")
        entries = list(self._props.get("entries") or [])
        if isinstance(path, str) and path.lower().endswith(".csv"):
            return dataview.write_csv(path, ["Data e hora", "Nível", "Mensagem"], [[e.get("at", ""), e.get("level", ""), e.get("text", "")] for e in entries])
        if not isinstance(path, str) or not path.strip():
            raise ValueError("informe o caminho do arquivo (ex.: \"log.txt\").")
        import os

        if not os.path.isdir(os.path.dirname(os.path.abspath(path))):
            raise ValueError(f"a pasta '{os.path.dirname(os.path.abspath(path))}' não existe.")
        with open(path, "w", encoding="utf-8") as f:
            for e in entries:
                f.write(f"{e.get('at', '')} [{str(e.get('level', '')).upper()}] {e.get('text', '')}\n")
        return len(entries)

    # ----- árvore (TreeView) -----
    def _tree(self) -> list[dict[str, Any]]:
        return structures.parse_tree(list(self._props.get("nodes") or []))

    def _paths(self) -> set[str]:
        raw = self._props.get("expandedPaths")
        return {str(p) for p in raw} if isinstance(raw, list) else set(self._initial_paths())

    def _initial_paths(self) -> list[str]:
        if self._props.get("expandAll") is not True:
            return []
        return [n["path"] for n in self._tree() if n["has_children"]]

    def _node_path(self, path: Any) -> str:
        if not isinstance(path, str) or structures.find_path(self._tree(), path) < 0:
            raise ValueError(f"'{self._id}' não tem o nó {path!r}. Use o caminho completo, como \"Pasta/Sub\".")
        return path

    def _tree_set(self, path: str, open_it: bool) -> None:
        now = self._paths()
        now.add(path) if open_it else now.discard(path)
        self._set("expandedPaths", sorted(now))

    def add_node(self, text: Any, parent: Any = None) -> str:
        self._require("add_node")
        name = structures.one_line(text).lstrip(">").strip().replace("/", "-")
        if not name:
            raise ValueError("o texto do nó não pode ser vazio.")
        flat = self._tree()
        if parent is None:
            at, depth, base = len(flat), 0, ""
        else:
            p = structures.find_path(flat, self._node_path(parent))
            at, depth, base = structures.subtree_end(flat, p), flat[p]["depth"] + 1, flat[p]["path"] + "/"
        if structures.find_path(flat, base + name) >= 0:
            raise ValueError(f"já existe o nó '{base}{name}'.")
        flat.insert(at, {"text": name, "depth": depth, "path": base + name, "has_children": False})
        self._set("nodes", structures.serialize_tree(flat))
        return base + name

    def remove_node(self, path: Any) -> None:
        self._require("remove_node")
        flat = self._tree()
        i = structures.find_path(flat, self._node_path(path))
        del flat[i : structures.subtree_end(flat, i)]
        self._set("nodes", structures.serialize_tree(flat))
        inside = lambda p: p == path or p.startswith(path + "/")  # noqa: E731
        self._set("expandedPaths", sorted(p for p in self._paths() if not inside(p)))
        if inside(str(self._props.get("selectedNode", ""))):
            self._set("selectedNode", "")

    def get_selected_node(self) -> Any:
        self._require("get_selected_node")
        return self._props.get("selectedNode") or None

    def get_children(self, path: Any = None) -> list[str]:
        self._require("get_children")
        flat = self._tree()
        if path is None:
            return [n["path"] for n in flat if n["depth"] == 0]
        i = structures.find_path(flat, self._node_path(path))
        return [n["path"] for n in flat[i + 1 : structures.subtree_end(flat, i)] if n["depth"] == flat[i]["depth"] + 1]

    def _select_node(self, path: Any) -> None:
        path = self._node_path(path)
        parts = path.split("/")
        opened = self._paths() | {"/".join(parts[:k]) for k in range(1, len(parts))}  # abre os pais: o nó fica à vista
        self._set("expandedPaths", sorted(opened))
        self._set("selectedNode", path)

    # ----- gráfico (Chart) -----
    MAX_POINTS = 1000

    def _points(self, data: Any) -> list[str]:
        pairs = list(data.items()) if isinstance(data, dict) else list(data)
        if len(pairs) > self.MAX_POINTS:
            raise ValueError(f"pontos demais para um gráfico ({len(pairs)}; o máximo é {self.MAX_POINTS}).")
        out = []
        for pair in pairs:
            try:
                label, value = pair
            except (TypeError, ValueError):
                raise TypeError("os dados do gráfico são um dicionário {rótulo: valor} ou uma lista de pares (rótulo, valor).") from None
            if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or value in (float("inf"), float("-inf")):
                raise TypeError(f"o valor de '{label}' deve ser um número (recebeu {value!r}).")
            if not structures.one_line(label):
                raise ValueError("o rótulo de um ponto não pode ser vazio.")
            out.append(structures.format_point(label, value))
        return out

    def add_data(self, label: Any, value: Any) -> None:
        self._require("add_data")
        self._set("data", self._points([*self.get_data(), (label, value)]))

    def get_data(self) -> list[tuple[str, Any]]:
        self._require("get_data")
        return structures.parse_points(list(self._props.get("data") or []))

    def set_title(self, text: Any) -> None:
        self._require("set_title")
        self._set("title", "" if text is None else str(text))

    # ----- propriedades (PropertyGrid) -----
    def get_properties(self) -> dict[str, Any]:
        self._require("get_properties")
        return dict(structures.parse_props(list(self._props.get("items") or [])))

    def get_value(self, *args: Any) -> Any:
        self._require("get_value")
        if self._type == "CodeEditor":
            if args:
                raise TypeError("get_value() do CodeEditor não recebe argumentos.")
            return str(self._props.get("value", ""))
        if not 1 <= len(args) <= 2:
            raise TypeError("get_value(nome, padrão=None) precisa do nome da propriedade.")
        return self.get_properties().get(str(args[0]), args[1] if len(args) > 1 else None)

    def set_properties(self, values: Any) -> None:
        self._require("set_properties")
        try:
            pairs = list(values.items())
        except AttributeError:
            raise TypeError("set_properties espera um dicionário {nome: valor}.") from None
        self._set("items", [structures.format_prop(k, v) for k, v in pairs])

    def _put_prop(self, name: Any, value: Any) -> None:
        key = structures.one_line(name)
        if not key or "=" in key:
            raise ValueError("o nome da propriedade não pode ser vazio nem conter '='.")
        items = list(self._props.get("items") or [])
        line = structures.format_prop(key, value)
        for i, raw in enumerate(items):
            if str(raw).split("=", 1)[0].strip() == key:
                items[i] = line
                break
        else:
            items.append(line)
        self._set("items", items)

    # ----- mídia: imagem, galeria, áudio e vídeo -----
    def _allow_media(self, value: Any) -> None:
        import os

        for v in value if isinstance(value, list) else [value]:
            if isinstance(v, str) and os.path.isabs(v):
                self._runtime.send({"type": "allow_path", "path": v})

    @staticmethod
    def _path(value: Any, what: str = "o caminho") -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{what} deve ser um texto não vazio (recebeu {value!r}).")
        return value.strip()

    def set_source(self, path: Any) -> None:
        self._require("set_source")
        self._set("source", self._path(path, "o caminho do arquivo"))
        if "pageCount" in self._props:  # PDF: o arquivo novo recomeça da primeira página
            self._set("pageCount", 0)
            self._set("page", 1)
        if "duration" in self._props:  # áudio/vídeo: o arquivo novo recomeça do zero
            self._set("duration", 0)
            self._set("currentTime", 0)
            self._set("playing", False)

    def zoom_in(self) -> None:
        self._require("zoom_in")
        self._zoom(25)

    def zoom_out(self) -> None:
        self._require("zoom_out")
        self._zoom(-25)

    def _zoom(self, delta: int) -> None:
        current = self._props.get("zoom", 100)
        current = current if isinstance(current, (int, float)) and not isinstance(current, bool) else 100
        if self._type == "PdfViewer":
            self._set("fitWidth", False)
            self._set("zoom", int(min(400, max(25, current + delta))))
            return
        self._set("fit", "actual")
        self._set("zoom", int(min(800, max(10, current + delta))))

    def _fit(self) -> None:
        self._require("fit")
        self._set("fit", "fit")

    def rotate(self, degrees: Any) -> None:
        self._require("rotate")
        if isinstance(degrees, bool) or not isinstance(degrees, (int, float)) or degrees % 90 != 0:
            raise ValueError(f"o giro deve ser múltiplo de 90 graus (recebeu {degrees!r}).")
        self._set("rotation", (int(self._props.get("rotation", 0) or 0) + int(degrees)) % 360)

    def reset_view(self) -> None:
        self._require("reset_view")
        self._set("fit", "fit")
        self._set("zoom", 100)
        self._set("rotation", 0)

    def add_image(self, path: Any) -> None:
        self._require("add_image")
        self._set("images", [*self._props.get("images", []), self._path(path, "o caminho da imagem")])

    def remove_image(self, path: Any) -> None:
        self._require("remove_image")
        images = list(self._props.get("images", []))
        if path not in images:
            raise ValueError(f"'{path}' não está na galeria '{self._id}'.")
        i = images.index(path)
        del images[i]
        self._set("images", images)
        sel = self._props.get("selectedIndex", -1)
        if sel == i:
            self._set("selectedIndex", -1)
        elif isinstance(sel, int) and sel > i:
            self._set("selectedIndex", sel - 1)

    def _step(self, delta: int) -> None:
        count = len(self._props.get("images", []))
        if count == 0:
            return
        sel = self._props.get("selectedIndex", -1)
        self._set("selectedIndex", 0 if sel < 0 and delta > 0 else (count - 1 if sel < 0 else (sel + delta) % count))

    def next(self) -> None:
        self._require("next")
        self._step(1)

    def previous(self) -> None:
        self._require("previous")
        self._step(-1)

    def _media(self, action: str, value: float | None = None) -> None:
        self._runtime.flush()
        message: dict[str, Any] = {"type": "command", "id": self._id, "name": "media", "action": action}
        if value is not None:
            message["value"] = value
        self._runtime.send(message)

    def play(self) -> None:
        self._require("play")
        self._media("play")

    def pause(self) -> None:
        self._require("pause")
        self._media("pause")

    def stop(self) -> None:
        self._require("stop")
        self._media("stop")

    def seek(self, seconds: Any) -> None:
        self._require("seek")
        self._media("seek", float(self._number(seconds, "os segundos", 0)))

    def set_volume(self, volume: Any) -> None:
        self._require("set_volume")
        v = self._number(volume, "o volume", 0)
        if v > 100:
            raise ValueError(f"o volume vai de 0 a 100 (recebeu {volume!r}).")
        self._set("volume", v)
        self._media("volume", float(v) / 100)

    def get_duration(self) -> float:
        self._require("get_duration")
        d = self._props.get("duration", 0)
        return float(d) if isinstance(d, (int, float)) and not isinstance(d, bool) else 0.0

    def get_current_time(self) -> float:
        self._require("get_current_time")
        d = self._props.get("currentTime", 0)
        return float(d) if isinstance(d, (int, float)) and not isinstance(d, bool) else 0.0

    # ----- arquivos: lista (FileList) e área de soltar (FileDropZone) -----
    @staticmethod
    def _file_info(path: Any) -> dict[str, Any]:
        import os

        p = str(path)
        try:
            st = os.stat(p)
            exists, size = os.path.isfile(p), st.st_size
        except OSError:
            exists, size = False, 0
        return {"name": os.path.basename(p) or p, "ext": os.path.splitext(p)[1].lstrip(".").lower(), "size": size, "exists": exists}

    def _refresh_infos(self) -> None:
        self._set("infos", [self._file_info(p) for p in self._props.get("files", [])])

    def _after_load(self) -> None:
        if self._type == "FileList" and self._props.get("files"):
            self._refresh_infos()

    def add_file(self, path: Any) -> None:
        self._require("add_file")
        p = self._path(path, "o caminho do arquivo")
        files = list(self._props.get("files", []))
        if p in files:
            return
        if len(files) >= 5000:
            raise ValueError("arquivos demais na lista (máximo 5000).")
        self._set("files", [*files, p])
        self._refresh_infos()

    def remove_file(self, path: Any) -> None:
        self._require("remove_file")
        files = list(self._props.get("files", []))
        if path not in files:
            raise ValueError(f"'{path}' não está na lista '{self._id}'.")
        files.remove(path)
        self._set("files", files)
        self._set("selectedIndexes", [])
        self._refresh_infos()

    def get_files(self) -> list[str]:
        self._require("get_files")
        return [str(p) for p in self._props.get("files", [])]

    def set_filters(self, filters: Any) -> None:
        self._require("set_filters")
        text = "" if filters is None else str(filters)
        if len(text) > 200:
            raise ValueError("a lista de extensões é longa demais (máximo 200 caracteres).")
        self._set("filters", text)

    # ----- PDF: páginas -----
    def _goto(self, page: int) -> None:
        count = self.get_page_count()
        self._set("page", min(max(1, page), count) if count > 0 else max(1, page))

    def next_page(self) -> None:
        self._require("next_page")
        self._goto(int(self._props.get("page", 1) or 1) + 1)

    def previous_page(self) -> None:
        self._require("previous_page")
        self._goto(int(self._props.get("page", 1) or 1) - 1)

    def go_to_page(self, page: Any) -> None:
        self._require("go_to_page")
        if isinstance(page, bool) or not isinstance(page, int):
            raise TypeError(f"o número da página deve ser um inteiro (recebeu {page!r}).")
        count = self.get_page_count()
        if page < 1 or (count > 0 and page > count):
            raise IndexError(f"'{self._id}' não tem a página {page}: ela vai de 1 a {count}." if count > 0 else "a primeira página é a 1.")
        self._set("page", page)

    # ----- texto formatado (RichTextEditor) e código (CodeEditor) -----
    def set_text(self, text: Any) -> None:
        self._require("set_text")
        self._set("value", richtext.text_to_html("" if text is None else str(text)))

    def get_text(self) -> str:
        self._require("get_text")
        return richtext.html_to_text(str(self._props.get("value", "")))

    def get_html(self) -> str:
        self._require("get_html")
        return str(self._props.get("value", ""))

    def get_markdown(self) -> str:
        self._require("get_markdown")
        return richtext.html_to_markdown(str(self._props.get("value", "")))

    def _edit(self, action: str, text: str = "") -> None:
        if len(text) > 100_000:
            raise ValueError("texto longo demais para inserir de uma vez (máximo 100000 caracteres).")
        self._runtime.flush()
        self._runtime.send({"type": "command", "id": self._id, "name": "edit", "action": action, "text": text})

    def insert_text(self, text: Any) -> None:
        self._require("insert_text")
        self._edit("insert_text", "" if text is None else str(text))

    def insert_link(self, url: Any) -> None:
        self._require("insert_link")
        if not isinstance(url, str) or richtext.SAFE_LINK.match(url.strip()) is None:
            raise ValueError(f"endereço inválido {url!r}: só http://, https:// e mailto: são aceitos.")
        self._edit("insert_link", url.strip())

    def format(self) -> None:
        self._require("format")
        self._edit("format")

    def set_language(self, language: Any) -> None:
        self._require("set_language")
        options = [p for p in SPECS[self._type]["props"] if p["key"] == "language"][0]["options"]
        if language not in options:
            raise ValueError(f"linguagem inválida {language!r}. Use: {', '.join(options)}.")
        self._set("language", language)

    def set_theme(self, theme: Any) -> None:
        self._require("set_theme")
        if theme not in ("auto", "light", "dark"):
            raise ValueError(f"tema inválido {theme!r}: use auto, light ou dark.")
        self._set("theme", theme)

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
        if self._type == "ImageViewer":
            self._set("source", "")
            return
        if self._type == "PdfViewer":
            self._set("source", "")
            self._set("page", 1)
            self._set("pageCount", 0)
            return
        if self._type == "ImageGallery":
            self._set("images", [])
            self._set("selectedIndex", -1)
            return
        if self._type == "FileList":
            self._set("files", [])
            self._set("infos", [])
            self._set("selectedIndexes", [])
            return
        if self._type == "FileDropZone":
            self._set("files", [])
            return
        if self._type == "TreeView":
            self._set("nodes", [])
            self._set("expandedPaths", [])
            self._set("selectedNode", "")
            return
        if self._type == "Chart":
            self._set("data", [])
            return
        if "entries" in self._props:  # LogViewer
            self._set("entries", [])
            return
        if "selectedIndexes" in self._props:
            self._set("selectedIndexes", [])
        if "page" in self._props:
            self._set("page", 0)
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
