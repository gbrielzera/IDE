"""Testes do runtime Python. Rodar na raiz do projeto:  python -m unittest discover -s tests/python -v"""

import json
import os
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "python"))

from vform_runtime.components import TrackedList, to_camel, to_snake  # noqa: E402
from vform_runtime.runtime import LineWriter, Runtime  # noqa: E402

COMMON = {"x": 0, "y": 0, "width": 100, "height": 24, "enabled": True, "visible": True}


def comps() -> dict:
    return {
        "txtNome": {"type": "TextField", "props": {**COMMON, "value": "", "placeholder": "", "readOnly": False}},
        "btnOk": {"type": "Button", "props": {**COMMON, "text": "OK"}},
        "cbUF": {"type": "ComboBox", "props": {**COMMON, "items": ["SP", "RJ"], "selectedIndex": -1}},
        "lblInfo": {"type": "Label", "props": {**COMMON, "text": "", "align": "left"}},
        "chk": {"type": "CheckBox", "props": {**COMMON, "text": "ok", "checked": False}},
        "tbl": {"type": "Table", "props": {**COMMON, "columns": ["a", "b"], "rows": [], "selectedIndex": -1}},
        "lst": {"type": "ListBox", "props": {**COMMON, "items": ["a", "b", "c"], "selectedIndex": -1}},
        "num": {"type": "NumericField", "props": {**COMMON, "value": 5, "minValue": 0, "maxValue": 10, "step": 2, "decimals": 0, "readOnly": False, "allowNegative": True}},
        "sld": {"type": "Slider", "props": {**COMMON, "value": 50, "minValue": 0, "maxValue": 100, "step": 0.1, "showValue": False}},
        "pb": {"type": "ProgressBar", "props": {**COMMON, "value": 40, "minValue": 0, "maxValue": 100, "indeterminate": False, "showLabel": False}},
        "sw": {"type": "ToggleSwitch", "props": {**COMMON, "text": "x", "checked": False}},
        "dt": {"type": "DatePicker", "props": {**COMMON, "value": "2020-01-01", "minDate": "", "maxDate": ""}},
        "pwd": {"type": "PasswordField", "props": {**COMMON, "value": "abc", "placeholder": "", "showToggle": False, "readOnly": False, "revealed": False}},
        "lnk": {"type": "Link", "props": {**COMMON, "text": "site", "url": "https://exemplo.org/"}},
        "ema": {"type": "TextField", "props": {**COMMON, "value": "", "placeholder": "", "readOnly": False, "required": True, "minLength": 0, "maxLength": 0, "validation": "email", "pattern": "", "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "chkAceito": {"type": "CheckBox", "props": {**COMMON, "text": "li", "checked": False, "required": True, "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "tp": {"type": "TimePicker", "props": {**COMMON, "value": "", "minuteStep": 1, "minTime": "09:00", "maxTime": "18:00", "allowClear": False, "required": False, "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "dtp": {"type": "DateTimePicker", "props": {**COMMON, "value": "", "minuteStep": 1, "minDateTime": "", "maxDateTime": "", "allowClear": False, "required": False, "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "mf": {"type": "MaskedField", "props": {**COMMON, "value": "", "mask": "(##) #####-####", "placeholder": "", "readOnly": False, "required": False, "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "ms": {"type": "MultiSelect", "props": {**COMMON, "items": ["a", "b", "c"], "selectedItems": [], "maxSelections": 2, "searchable": False, "emptyMessage": "", "required": False, "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "cp": {"type": "ColorPicker", "props": {**COMMON, "value": "#41618a", "showPalette": False}},
        "fp": {"type": "FilePicker", "props": {**COMMON, "value": "", "paths": [], "buttonText": "", "dialogTitle": "", "filters": "", "multiple": False, "allowDirectories": False, "required": False, "errorMessage": "", "validateOnChange": False, "validateOnBlur": True, "error": ""}},
        "nav": {"type": "NavigationPanel", "props": {**COMMON, "title": "Menu", "items": ["Início", "Dados"], "selectedIndex": 0, "collapsible": False, "collapsed": False}},
        "acd": {"type": "Accordion", "props": {**COMMON, "sections": ["A", "B", "C"], "selectedIndex": 0, "sectionHeight": 100, "allowMultiple": False, "defaultExpanded": "first", "expandedIndexes": None}},
        "acm": {"type": "Accordion", "props": {**COMMON, "sections": ["A", "B", "C"], "selectedIndex": 0, "sectionHeight": 100, "allowMultiple": True, "defaultExpanded": "all", "expandedIndexes": None}},
        "scr": {"type": "ScrollArea", "props": {**COMMON, "contentWidth": 400, "contentHeight": 400, "horizontalScroll": True, "verticalScroll": True, "smoothScroll": False, "scrollX": 5, "scrollY": 0}},
        "dg": {"type": "DataGrid", "props": {**COMMON, "columns": ["Nome", "Idade"], "pagination": True, "pageSize": 2, "rows": [], "selectedIndexes": [], "sortColumn": -1, "sortDescending": False, "filters": {}, "page": 0}},
        "lv": {"type": "ListView", "props": {**COMMON, "items": ["a | 1", "b", "c"], "selectedIndex": -1, "selectionMode": "single", "selectedIndexes": []}},
        "lg": {"type": "LogViewer", "props": {**COMMON, "maxEntries": 10, "entries": [], "filterLevel": "all"}},
        "trv": {"type": "TreeView", "props": {**COMMON, "nodes": ["Projeto", ">Docs", ">>a.pdf", ">Imagens", "Morto"], "showIcons": True, "indentSize": 18, "expandAll": False, "expandedPaths": None, "selectedNode": ""}},
        "cht": {"type": "Chart", "props": {**COMMON, "kind": "bar", "title": "T", "data": ["Jan: 10", "Fev: 25"], "showLegend": True, "showGrid": True}},
        "pg": {"type": "PropertyGrid", "props": {**COMMON, "items": ["Nome = Meu", "Larg = 640", "Ativo = true"], "readOnly": False, "selectedName": ""}},
        "iv": {"type": "ImageViewer", "props": {**COMMON, "source": "", "fit": "fit", "zoom": 100, "rotation": 0, "altText": ""}},
        "gal": {"type": "ImageGallery", "props": {**COMMON, "images": [], "selectedIndex": -1, "layout": "grid", "thumbnailSize": 96, "emptyMessage": ""}},
        "au": {"type": "AudioPlayer", "props": {**COMMON, "source": "", "autoplay": False, "loop": False, "volume": 80, "showControls": True, "duration": 0, "currentTime": 0, "playing": False}},
        "vd": {"type": "VideoPlayer", "props": {**COMMON, "source": "", "autoplay": False, "loop": False, "muted": False, "showControls": True, "volume": 80, "duration": 12.5, "currentTime": 3, "playing": False}},
        "fl": {"type": "FileList", "props": {**COMMON, "files": [], "multiple": False, "showSize": True, "showType": True, "allowRemove": True, "emptyMessage": "", "infos": [], "selectedIndexes": []}},
        "dz": {"type": "FileDropZone", "props": {**COMMON, "multiple": True, "filters": "", "maxFiles": 10, "maxFileSize": 50, "message": "", "files": []}},
        "crd": {"type": "Card", "props": {**COMMON, "title": "t", "subtitle": "", "collapsible": True, "collapsed": False}},
    }


class Harness:
    def __init__(self) -> None:
        self.sent: list = []
        self.rt = Runtime(self.sent.append)

    def load(self, script: str = "", name: str = "Main.py") -> None:
        self.rt.handle({
            "type": "load_form",
            "form": {"name": "Main", "title": "Principal", "width": 640, "height": 480},
            "components": comps(),
            "script": textwrap.dedent(script),
            "script_name": name,
        })

    def of(self, kind: str) -> list:
        return [m for m in self.sent if m["type"] == kind]

    def errors(self) -> list:
        return [m for m in self.of("console") if m["level"] == "error"]

    def event(self, comp_id: str, name: str, **args) -> None:
        self.rt.handle({"type": "event", "id": comp_id, "name": name, "args": args})

    def sync(self, comp_id: str, prop: str, value) -> None:
        self.rt.handle({"type": "sync", "id": comp_id, "prop": prop, "value": value})

    def clear(self) -> None:
        self.sent.clear()


class NamesTest(unittest.TestCase):
    def test_conversao_entre_snake_e_camel(self) -> None:
        self.assertEqual(to_camel("selected_index"), "selectedIndex")
        self.assertEqual(to_camel("text"), "text")
        self.assertEqual(to_snake("readOnly"), "read_only")
        self.assertEqual(to_snake("fontSize"), "font_size")


class LoadTest(unittest.TestCase):
    def test_executa_script_e_on_load_e_envia_um_unico_patch(self) -> None:
        h = Harness()
        h.load("""
            form.lblInfo.text = "antes"

            @form.on_load
            def inicio():
                form.lblInfo.text = "pronto"
                form.txtNome.placeholder = "Seu nome"
        """)
        patches = h.of("patch")
        self.assertEqual(len(patches), 1)
        self.assertEqual(
            patches[0]["changes"],
            [
                {"id": "lblInfo", "prop": "text", "value": "pronto"},  # a última escrita vence
                {"id": "txtNome", "prop": "placeholder", "value": "Seu nome"},
            ],
        )
        self.assertEqual(h.of("loaded"), [{"type": "loaded", "ok": True}])

    def test_sem_alteracoes_nao_envia_patch(self) -> None:
        h = Harness()
        h.load("x = 1")
        self.assertEqual(h.of("patch"), [])
        self.assertEqual(h.of("loaded")[0]["ok"], True)

    def test_valor_igual_ao_atual_nao_gera_mudanca(self) -> None:
        h = Harness()
        h.load("form.btnOk.text = 'OK'")
        self.assertEqual(h.of("patch"), [])

    def test_titulo_da_janela_vira_patch_do_formulario(self) -> None:
        h = Harness()
        h.load("app.title = 'Cadastro'")
        self.assertEqual(h.of("patch")[0]["changes"], [{"id": ":form", "prop": "title", "value": "Cadastro"}])

    def test_app_title_comeca_com_o_titulo_do_formulario(self) -> None:
        h = Harness()
        h.load("form.lblInfo.text = app.title")
        self.assertEqual(h.of("patch")[0]["changes"], [{"id": "lblInfo", "prop": "text", "value": "Principal"}])

    def test_app_open_form_envia_navigate_depois_de_enviar_o_que_ja_mudou(self) -> None:
        h = Harness()
        h.load('''
            form.lblInfo.text = "saindo"
            app.open_form("Tela2")
        ''')
        kinds = [m["type"] for m in h.sent]
        self.assertLess(kinds.index("patch"), kinds.index("navigate"))  # o que o script já alterou chega antes
        self.assertEqual(h.of("navigate"), [{"type": "navigate", "form": "Tela2"}])


class EventsTest(unittest.TestCase):
    def test_click_chama_handler_com_ou_sem_argumento(self) -> None:
        h = Harness()
        h.load("""
            calls = []

            @form.btnOk.on_click
            def sem_arg():
                calls.append("sem")

            @form.btnOk.on_click
            def com_arg(ev):
                calls.append(("com", ev.sender.id, ev.name))
                form.lblInfo.text = str(calls)
        """)
        h.clear()
        h.event("btnOk", "click")
        self.assertEqual(h.errors(), [])
        text = h.of("patch")[0]["changes"][0]["value"]
        self.assertEqual(text, "['sem', ('com', 'btnOk', 'click')]")

    def test_sync_atualiza_o_espelho_antes_do_evento(self) -> None:
        h = Harness()
        h.load("""
            @form.txtNome.on_change
            def mudou(ev):
                form.lblInfo.text = "Olá, " + form.txtNome.value + "! (" + ev.value + ")"
        """)
        h.clear()
        h.sync("txtNome", "value", "Ana")
        self.assertEqual(h.sent, [])  # sync não responde nada
        h.event("txtNome", "change", value="Ana")
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "Olá, Ana! (Ana)")

    def test_registro_por_on_e_como_decorador(self) -> None:
        h = Harness()
        h.load("""
            def a(): form.lblInfo.text = "a"
            form.btnOk.on("click", a)

            @form.chk.on("change")
            def b(ev): form.lblInfo.text = f"marcado={form.chk.checked}"
        """)
        h.clear()
        h.event("btnOk", "click")
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "a")
        h.clear()
        h.sync("chk", "checked", True)
        h.event("chk", "change", checked=True)
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "marcado=True")

    def test_evento_invalido_para_o_tipo_gera_erro_claro(self) -> None:
        h = Harness()
        h.load("form.btnOk.on_change(lambda: None)")
        self.assertIn("não tem o evento 'on_change'", h.errors()[0]["text"])
        self.assertIn("on_click", h.errors()[0]["text"])
        self.assertEqual(h.of("loaded")[0]["ok"], False)

    def test_eventos_para_ids_ou_nomes_desconhecidos_sao_ignorados(self) -> None:
        h = Harness()
        h.load("")
        h.clear()
        h.event("naoExiste", "click")
        h.event("btnOk", "voar")
        self.assertEqual(h.sent, [])


class ComponentsTest(unittest.TestCase):
    def test_leitura_snake_case_e_apelido_text_do_textfield(self) -> None:
        h = Harness()
        h.load("""
            form.txtNome.text = "Maria"          # apelido de value
            form.cbUF.selected_index = 1
            lido = (form.txtNome.value, form.cbUF.selected_item, form.txtNome.read_only)
            form.lblInfo.text = str(lido)
        """)
        changes = h.of("patch")[0]["changes"]
        self.assertIn({"id": "txtNome", "prop": "value", "value": "Maria"}, changes)
        self.assertIn({"id": "cbUF", "prop": "selectedIndex", "value": 1}, changes)
        self.assertIn({"id": "lblInfo", "prop": "text", "value": "('Maria', 'RJ', False)"}, changes)

    def test_selected_item_pode_ser_atribuido(self) -> None:
        h = Harness()
        h.load("form.cbUF.selected_item = 'RJ'\nform.lst.selected_item = 'nada'")
        changes = {(c["id"], c["prop"]): c["value"] for c in h.of("patch")[0]["changes"]}
        self.assertEqual(changes[("cbUF", "selectedIndex")], 1)
        self.assertNotIn(("lst", "selectedIndex"), changes)  # -1 → -1: sem mudança

    def test_add_item_remove_clear_e_listas_rastreadas(self) -> None:
        h = Harness()
        h.load("""
            form.cbUF.add_item("MG")
            form.cbUF.items.append("BA")
            form.cbUF.items += ["CE"]
            form.cbUF.remove_item("SP")
        """)
        last = [c for c in h.of("patch")[0]["changes"] if c["id"] == "cbUF" and c["prop"] == "items"]
        self.assertEqual(last[-1]["value"], ["RJ", "MG", "BA", "CE"])

        h = Harness()
        h.load("form.lst.selected_index = 2\nform.lst.remove_at(0)\nx = form.lst.selected_index\nform.lblInfo.text = str(x)")
        changes = {(c["id"], c["prop"]): c["value"] for c in h.of("patch")[0]["changes"]}
        self.assertEqual(changes[("lst", "items")], ["b", "c"])
        self.assertEqual(changes[("lblInfo", "text")], "1")  # a seleção acompanhou o item

        h = Harness()
        h.load("form.cbUF.selected_index = 0\nform.cbUF.clear()")
        changes = {(c["id"], c["prop"]): c["value"] for c in h.of("patch")[0]["changes"]}
        self.assertEqual(changes[("cbUF", "items")], [])
        self.assertEqual(changes[("cbUF", "selectedIndex")], -1)

    def test_table_add_row(self) -> None:
        h = Harness()
        h.load("form.tbl.add_row([1, 'x'])\nform.tbl.add_row((2, 'y'))")
        self.assertEqual(h.of("patch")[0]["changes"], [{"id": "tbl", "prop": "rows", "value": [[1, "x"], [2, "y"]]}])
        h = Harness()
        h.load("form.cbUF.add_row([1])")
        self.assertIn("não tem o método 'add_row'", h.errors()[0]["text"])

    def test_remove_item_inexistente_e_erro_do_usuario(self) -> None:
        h = Harness()
        h.load("form.cbUF.remove_item('XX')")
        self.assertIn("ValueError", h.errors()[0]["text"])
        self.assertIn("'XX' não está na lista", h.errors()[0]["text"])

    def test_atribuir_tupla_a_lista_vira_lista(self) -> None:
        h = Harness()
        h.load("form.cbUF.items = ('A', 'B')")
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], ["A", "B"])

    def test_geometria_e_estado_sao_propriedades(self) -> None:
        h = Harness()
        h.load("form.btnOk.x = 50\nform.btnOk.visible = False\nform.btnOk.enabled = False")
        props = {c["prop"] for c in h.of("patch")[0]["changes"]}
        self.assertEqual(props, {"x", "visible", "enabled"})


class ErrorsTest(unittest.TestCase):
    def test_id_inexistente_lista_os_validos(self) -> None:
        h = Harness()
        h.load("form.btnOkk.text = 'x'")
        text = h.errors()[0]["text"]
        self.assertIn("AttributeError: Não há componente com o ID 'btnOkk'", text)
        self.assertIn("btnOk", text)
        self.assertIn("txtNome", text)

    def test_propriedade_inexistente_lista_as_disponiveis(self) -> None:
        h = Harness()
        h.load("form.btnOk.cor = 'red'")
        text = h.errors()[0]["text"]
        self.assertIn("não tem 'cor'", text)
        self.assertIn("text", text)

    def test_nao_deixa_criar_atributos_no_form(self) -> None:
        h = Harness()
        h.load("form.contador = 0")
        self.assertIn("não é permitido", h.errors()[0]["text"])

    def test_acesso_por_colchetes_e_contem(self) -> None:
        h = Harness()
        h.load("""
            nome = "txtNome"
            form[nome].value = "via colchetes"
            assert "btnOk" in form and "x" not in form and len(form) == 39
        """)
        self.assertEqual(h.errors(), [])
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "via colchetes")

    def test_erro_de_execucao_traz_a_linha_do_arquivo_do_usuario(self) -> None:
        h = Harness()
        h.load("""
            x = 1

            def dividir():
                return 1 / 0

            dividir()
        """)
        err = h.errors()[0]
        self.assertEqual(err["line"], 5)  # a linha da divisão, não a do runtime
        self.assertEqual(err["file"], "Main.py")
        self.assertIn("ZeroDivisionError", err["text"])
        self.assertIn('linha 5, em dividir', err["text"])
        self.assertIn("return 1 / 0", err["text"])
        self.assertNotIn("runtime.py", err["text"])
        self.assertEqual(h.of("loaded")[0]["ok"], False)

    def test_erro_de_sintaxe_traz_a_linha(self) -> None:
        h = Harness()
        h.load("x = 1\ny = (2 +\n")
        err = h.errors()[0]
        self.assertIsNotNone(err["line"])
        self.assertIn("SyntaxError", err["text"])
        self.assertEqual(h.of("loaded")[0]["ok"], False)

    def test_erro_no_handler_nao_derruba_o_runtime(self) -> None:
        h = Harness()
        h.load("""
            @form.btnOk.on_click
            def quebra():
                raise RuntimeError("boom")

            @form.btnOk.on_click
            def segue():
                form.lblInfo.text = "segui"

            @form.chk.on_change
            def ok():
                form.lblInfo.text = "chk"
        """)
        h.clear()
        h.event("btnOk", "click")
        self.assertIn("RuntimeError: boom", h.errors()[0]["text"])
        self.assertEqual(h.errors()[0]["line"], 4)
        # O segundo handler do mesmo evento ainda roda, e as alterações dele chegam à IDE.
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "segui")
        h.clear()
        h.event("chk", "change", checked=True)
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "chk")

    def test_erro_no_script_ainda_deixa_registrar_handlers_antes_dele(self) -> None:
        h = Harness()
        h.load("""
            @form.btnOk.on_click
            def ok():
                form.lblInfo.text = "ok"

            1 / 0
        """)
        self.assertEqual(len(h.errors()), 1)
        h.clear()
        h.event("btnOk", "click")
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "ok")

    def test_erro_em_on_load_nao_impede_os_outros(self) -> None:
        h = Harness()
        h.load("""
            @form.on_load
            def a(): raise ValueError("x")

            @form.on_load
            def b(): form.lblInfo.text = "b rodou"
        """)
        self.assertEqual(len(h.errors()), 1)
        self.assertEqual(h.of("patch")[0]["changes"][0]["value"], "b rodou")


class ControlTest(unittest.TestCase):
    def test_ping_pong_e_shutdown(self) -> None:
        h = Harness()
        self.assertTrue(h.rt.handle({"type": "ping"}))
        self.assertEqual(h.sent, [{"type": "pong"}])
        self.assertFalse(h.rt.handle({"type": "shutdown"}))

    def test_mensagens_estranhas_viram_aviso(self) -> None:
        h = Harness()
        self.assertTrue(h.rt.handle({"type": "xpto"}))
        self.assertTrue(h.rt.handle({"type": "_invalid", "raw": "{lixo"}))
        self.assertEqual([m["level"] for m in h.of("console")], ["warn", "warn"])

    def test_show_message_e_close_enviam_as_alteracoes_pendentes_antes(self) -> None:
        h = Harness()
        h.load("form.lblInfo.text = 'salvo'\napp.show_message('Pronto!', 'Aviso')\napp.close()")
        self.assertEqual([m["type"] for m in h.sent], ["patch", "message", "close", "loaded"])
        self.assertEqual(h.of("message")[0], {"type": "message", "text": "Pronto!", "title": "Aviso"})

    def test_tracked_list_avisa_a_cada_mutacao(self) -> None:
        seen: list = []
        lst = TrackedList([1], seen.append)
        lst.append(2)
        lst[0] = 9
        del lst[1]
        lst.sort()
        self.assertEqual(seen, [[1, 2], [9, 2], [9], [9]])


class LineWriterTest(unittest.TestCase):
    def test_divide_em_linhas_e_esvazia_o_resto(self) -> None:
        out: list = []
        w = LineWriter("info", lambda level, text: out.append((level, text)))
        w.write("a\nb")
        w.write("c\n\nd")
        self.assertEqual(out, [("info", "a"), ("info", "bc"), ("info", "")])
        w.flush()
        self.assertEqual(out[-1], ("info", "d"))


class SubprocessTest(unittest.TestCase):
    """Roda o main.py de verdade, como a IDE faz, com pipes."""

    def start(self, cwd: str) -> subprocess.Popen:
        return subprocess.Popen(
            [sys.executable, "-X", "utf8", "-u", str(ROOT / "python" / "vform_runtime" / "main.py")],
            cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"},
        )

    @staticmethod
    def send(proc: subprocess.Popen, message: dict) -> None:
        assert proc.stdin
        proc.stdin.write(json.dumps(message, ensure_ascii=False) + "\n")
        proc.stdin.flush()

    @staticmethod
    def read_until(proc: subprocess.Popen, kind: str) -> list:
        assert proc.stdout
        got = []
        while True:
            line = proc.stdout.readline()
            if not line:
                raise AssertionError(f"processo terminou sem enviar {kind!r}; recebido: {got}")
            msg = json.loads(line)
            got.append(msg)
            if msg["type"] == kind:
                return got

    def test_protocolo_completo_print_unicode_e_importacao_do_projeto(self) -> None:
        with tempfile.TemporaryDirectory() as project:
            Path(project, "auxiliar.py").write_text("SAUDACAO = 'olá'\n", encoding="utf-8")
            proc = self.start(project)
            try:
                script = textwrap.dedent("""
                    import auxiliar

                    print("ação:", auxiliar.SAUDACAO)

                    @form.btnOk.on_click
                    def clicou():
                        print("clicou!", form.txtNome.value)
                        form.lblInfo.text = auxiliar.SAUDACAO + " " + form.txtNome.value
                """)
                self.send(proc, {"type": "ping"})
                self.assertEqual(self.read_until(proc, "pong")[-1], {"type": "pong"})
                self.send(proc, {"type": "load_form", "form": {"title": "T"}, "components": comps(),
                                 "script": script, "script_name": "Main.py"})
                got = self.read_until(proc, "loaded")
                self.assertIn({"type": "console", "level": "info", "text": "ação: olá"}, got)
                self.assertEqual(got[-1], {"type": "loaded", "ok": True})

                self.send(proc, {"type": "sync", "id": "txtNome", "prop": "value", "value": "João"})
                self.send(proc, {"type": "event", "id": "btnOk", "name": "click", "args": {}})
                self.send(proc, {"type": "ping"})
                got = self.read_until(proc, "pong")
                self.assertIn({"type": "console", "level": "info", "text": "clicou! João"}, got)
                patch = next(m for m in got if m["type"] == "patch")
                self.assertEqual(patch["changes"], [{"id": "lblInfo", "prop": "text", "value": "olá João"}])

                self.send(proc, {"type": "shutdown"})
                self.assertEqual(proc.wait(timeout=10), 0)
            finally:
                if proc.poll() is None:
                    proc.kill()
                for stream in (proc.stdin, proc.stdout, proc.stderr):
                    if stream:
                        stream.close()

    def test_erro_e_mensagem_invalida_nao_derrubam_o_processo(self) -> None:
        with tempfile.TemporaryDirectory() as project:
            proc = self.start(project)
            try:
                assert proc.stdin
                proc.stdin.write("isto não é json\n")
                proc.stdin.flush()
                self.send(proc, {"type": "load_form", "form": {}, "components": comps(),
                                 "script": "1/0", "script_name": "Main.py"})
                got = self.read_until(proc, "loaded")
                levels = [(m["level"], m.get("line")) for m in got if m["type"] == "console"]
                self.assertEqual(levels[0][0], "warn")
                self.assertIn(("error", 1), levels)
                self.send(proc, {"type": "ping"})
                self.read_until(proc, "pong")  # continua vivo
                proc.stdin.close()  # a IDE fechou o canal: o processo encerra sozinho
                self.assertEqual(proc.wait(timeout=10), 0)
            finally:
                if proc.poll() is None:
                    proc.kill()
                for stream in (proc.stdout, proc.stderr):
                    if stream:
                        stream.close()


if __name__ == "__main__":
    unittest.main()


class RegistryTest(unittest.TestCase):
    """O runtime lê o MESMO registry/components.json da IDE: nada de tabelas duplicadas."""

    def test_todo_metodo_do_registro_existe_no_componente(self) -> None:
        from vform_runtime import registry
        from vform_runtime.components import Component

        for name in registry.DATA["methods"]:
            self.assertIn(name, dir(Component), f"Component.{name} não existe")  # `error` é um descritor (propriedade nos campos, método no LogViewer)
        for comp_type, methods in registry.METHODS.items():
            self.assertLessEqual(methods, set(registry.DATA["methods"]), comp_type)

    def test_eventos_e_listas_vem_do_registro(self) -> None:
        from vform_runtime import registry

        self.assertEqual(registry.EVENTS["ListBox"], ("change", "double_click", "focus", "blur", "mouse_enter", "mouse_leave"))
        self.assertEqual(registry.list_props("Table"), frozenset({"columns", "rows"}))
        self.assertEqual(registry.ALIASES["TextField"], {"text": "value"})
        self.assertIn("ComboBox", registry.SELECTED_ITEM)
        self.assertNotIn("Tabs", registry.SELECTED_ITEM)

    def test_metodo_fora_do_tipo_da_erro_claro(self) -> None:
        h = Harness()
        h.load("form.btnOk.add_item('x')")
        self.assertIn("não tem o método 'add_item'", h.errors()[0]["text"])


class CommonApiTest(unittest.TestCase):
    def changes(self, h: Harness) -> list:
        return [c for m in h.of("patch") for c in m["changes"]]

    def test_mostrar_ocultar_habilitar_e_dica(self) -> None:
        h = Harness()
        h.load("""
            form.btnOk.hide()
            form.btnOk.disable()
            form.btnOk.set_tooltip("Salva")
            form.btnOk.show()
        """)
        self.assertEqual(
            self.changes(h),
            [
                {"id": "btnOk", "prop": "visible", "value": True},  # a última escrita vence
                {"id": "btnOk", "prop": "enabled", "value": False},
                {"id": "btnOk", "prop": "tooltip", "value": "Salva"},
            ],
        )

    def test_set_visible_e_set_enabled_aceitam_booleanos(self) -> None:
        h = Harness()
        h.load("form.btnOk.set_visible(0)\nform.btnOk.set_enabled(False)")
        self.assertEqual(
            self.changes(h),
            [{"id": "btnOk", "prop": "visible", "value": False}, {"id": "btnOk", "prop": "enabled", "value": False}],
        )

    def test_posicao_e_tamanho_validam_os_argumentos(self) -> None:
        h = Harness()
        h.load("form.btnOk.set_position(10, 20.5)\nform.btnOk.set_size(100, 40)")
        got = {(c["prop"], c["value"]) for c in self.changes(h)}
        self.assertEqual(got, {("x", 10), ("y", 20.5), ("height", 40)})  # a largura já era 100: não muda
        for bad in ("form.btnOk.set_position('a', 1)", "form.btnOk.set_size(0, 10)", "form.btnOk.set_size(True, 10)"):
            h = Harness()
            h.load(bad)
            self.assertEqual(len(h.errors()), 1, bad)

    def test_focus_envia_comando_depois_das_alteracoes(self) -> None:
        h = Harness()
        h.load("form.txtNome.text = 'novo'\nform.txtNome.focus()\nform.txtNome.blur()")
        kinds = [m["type"] for m in h.sent]
        self.assertLess(kinds.index("patch"), kinds.index("command"))
        self.assertEqual(h.of("command"), [
            {"type": "command", "id": "txtNome", "name": "focus"},
            {"type": "command", "id": "txtNome", "name": "blur"},
        ])

    def test_metodos_que_o_tipo_nao_tem_dao_erro_claro(self) -> None:
        h = Harness()
        h.load("form.lblInfo.focus()")  # Label não recebe foco
        self.assertIn("não tem o método 'focus'", h.errors()[0]["text"])

    def test_reset_volta_ao_desenhado_sem_mexer_em_posicao_e_tamanho(self) -> None:
        h = Harness()
        h.load("""
            form.cbUF.add_item("SP")
            form.cbUF.selected_index = 1
            form.cbUF.set_tooltip("x")
            form.cbUF.set_position(5, 5)
            form.cbUF.reset()
        """)
        got = {c["prop"]: c["value"] for c in self.changes(h)}
        self.assertEqual((got["x"], got["y"]), (5, 5))  # posição e tamanho não são tocados pelo reset
        self.assertNotIn("width", got)
        cb = comps()["cbUF"]["props"]  # volta ao que foi desenhado, não ao padrão do tipo
        self.assertEqual(got["items"], cb["items"])
        self.assertEqual((got["selectedIndex"], got["tooltip"]), (cb.get("selectedIndex", -1), cb.get("tooltip", "")))
        h.clear()
        h.event("cbUF", "change")  # o runtime segue vivo
        self.assertEqual(h.errors(), [])


class ResetTest(unittest.TestCase):
    def test_reset_mantem_o_que_foi_definido_no_desenho(self) -> None:
        sent: list = []
        rt = Runtime(sent.append)
        rt.handle({
            "type": "load_form",
            "form": {"name": "Main"},
            "components": {
                "txt": {"type": "TextField", "props": {"value": "oi", "required": True, "validation": "email"}},
                "cb": {"type": "ComboBox", "props": {"items": ["Recife", "Natal"], "selectedIndex": 1}},
            },
            "script": textwrap.dedent("""
                for _ in range(2):  # o segundo reset confere que o desenho original não foi alterado
                    form.txt.value = "x"
                    form.txt.set_required(False)
                    form.cb.items.append("Belém")
                    form.cb.selected_index = 2
                    form.txt.reset()
                    form.cb.reset()
            """),
            "script_name": "Main.py",
        })
        self.assertEqual([m for m in sent if m["type"] == "console" and m["level"] == "error"], [])
        txt, cb = rt.form.txt, rt.form.cb
        self.assertEqual((txt.value, txt.required, txt.validation), ("oi", True, "email"))
        self.assertEqual((list(cb.items), cb.selected_item), (["Recife", "Natal"], "Natal"))


class V03ComponentsTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    def test_numeric_incrementa_pelo_passo_e_respeita_a_faixa(self) -> None:
        h = Harness()
        h.load("""
            form.num.increment()
            form.num.increment()
            form.num.increment()
            form.num.increment()
        """)
        self.assertEqual(self.last(h)[("num", "value")], 10)  # 5 → 7 → 9 → 10 (máximo)
        h = Harness()
        h.load("form.num.decrement(100)")
        self.assertEqual(self.last(h)[("num", "value")], 0)

    def test_set_range_ajusta_o_valor_e_valida(self) -> None:
        h = Harness()
        h.load("form.num.set_range(6, 8)")
        self.assertEqual(self.last(h), {("num", "minValue"): 6, ("num", "maxValue"): 8, ("num", "value"): 6})
        h = Harness()
        h.load("form.num.set_range(9, 1)")
        self.assertIn("não pode ser maior", h.errors()[0]["text"])

    def test_slider_com_passo_decimal_nao_acumula_erro_de_ponto_flutuante(self) -> None:
        h = Harness()
        h.load("""
            form.sld.value = 0.1
            form.sld.increment()
            form.sld.increment()
        """)
        self.assertEqual(self.last(h)[("sld", "value")], 0.3)

    def test_progressbar_incrementa_um_por_padrao_ou_o_que_for_pedido(self) -> None:
        h = Harness()
        h.load("form.pb.increment(25)")
        self.assertEqual(self.last(h)[("pb", "value")], 65)
        h = Harness()
        h.load("form.pb.decrement()")  # barra de progresso não tem decrement
        self.assertIn("não tem o método 'decrement'", h.errors()[0]["text"])

    def test_interruptor(self) -> None:
        h = Harness()
        h.load("""
            form.sw.toggle()
            form.sw.turn_off()
            form.sw.turn_on()
        """)
        self.assertEqual(self.last(h)[("sw", "checked")], True)

    def test_data_de_hoje_e_limpar(self) -> None:
        import datetime

        h = Harness()
        h.load("form.dt.set_today()")
        self.assertEqual(self.last(h)[("dt", "value")], datetime.date.today().isoformat())
        h = Harness()
        h.load("form.dt.clear()")
        self.assertEqual(self.last(h)[("dt", "value")], "")

    def test_senha_mostrar_esconder_limpar_e_apelido_text(self) -> None:
        h = Harness()
        h.load("""
            form.pwd.show_password()
            assert form.pwd.text == "abc"
            form.pwd.clear()
        """)
        self.assertEqual(self.last(h), {("pwd", "revealed"): True, ("pwd", "value"): ""})
        self.assertEqual(h.errors(), [])

    def test_link_open_pede_a_ide_para_abrir(self) -> None:
        h = Harness()
        h.load("form.lnk.open()")
        self.assertEqual(h.of("open_url"), [{"type": "open_url", "url": "https://exemplo.org/"}])

    def test_clear_de_lista_continua_funcionando(self) -> None:
        h = Harness()
        h.load("form.lst.clear()")
        self.assertEqual(self.last(h)[("lst", "items")], [])


class V03PropsTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    def test_card_recolhe_expande_e_alterna(self) -> None:
        h = Harness()
        h.load("""
            form.crd.collapse()
            assert form.crd.collapsed is True
            form.crd.toggle()
            assert form.crd.collapsed is False
            form.crd.toggle()
        """)
        self.assertEqual(h.errors(), [])
        self.assertEqual(self.last(h)[("crd", "collapsed")], True)

    def test_toggle_do_interruptor_continua_mexendo_em_checked(self) -> None:
        h = Harness()
        h.load("form.sw.toggle()")
        self.assertEqual(self.last(h), {("sw", "checked"): True})

    def test_progresso_indeterminado(self) -> None:
        h = Harness()
        h.load("""
            form.pb.start_indeterminate()
            form.pb.stop_indeterminate()
            form.pb.start_indeterminate()
        """)
        self.assertEqual(self.last(h)[("pb", "indeterminate")], True)

    def test_complete_dispara_uma_vez_ao_chegar_no_maximo(self) -> None:
        h = Harness()
        h.load("""
            vezes = []

            @form.pb.on_complete
            def fim(ev):
                vezes.append(ev.value)
                form.lblInfo.text = "pronto " + str(len(vezes))

            form.pb.increment(30)   # 70: ainda não
            form.pb.increment(30)   # 100: completou
            form.pb.increment(30)   # continua em 100: não repete
            form.pb.value = 10
            form.pb.value = 100     # completou de novo
        """)
        self.assertEqual(h.errors(), [])
        self.assertEqual(self.last(h)[("lblInfo", "text")], "pronto 2")

    def test_sem_negativos_o_minimo_fica_em_zero(self) -> None:
        h = Harness()
        h.load("""
            form.num.set_range(-10, 10)
            form.num.allow_negative = False
            form.num.decrement(100)
        """)
        self.assertEqual(self.last(h)[("num", "value")], 0)


class ValidationTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    def test_regras_basicas_do_modulo(self) -> None:
        from vform_runtime.validation import check

        base = {"required": False, "minLength": 0, "maxLength": 0, "validation": "none", "pattern": "", "errorMessage": ""}
        tf = lambda **kw: check("TextField", {**base, **kw})  # noqa: E731
        self.assertIsNone(tf(value=""))  # vazio e opcional
        self.assertIn("obrigatório", tf(value="  ", required=True))
        self.assertIn("pelo menos 3", tf(value="ab", minLength=3))
        self.assertIn("no máximo 3", tf(value="abcd", maxLength=3))
        self.assertIsNone(tf(value="abc", minLength=3, maxLength=3))
        for rule, good, bad in (
            ("email", "ana@exemplo.com", "ana@"),
            ("url", "https://a.com/x", "ftp://a.com"),
            ("integer", "-42", "4.2"),
            ("number", "4,5", "4,5,6"),
            ("digits", "0123", "12a"),
        ):
            self.assertIsNone(tf(value=good, validation=rule), rule)
            self.assertIsNotNone(tf(value=bad, validation=rule), rule)
        self.assertIsNone(tf(value="AB-123", pattern="[A-Z]{2}-\d{3}"))
        self.assertIn("formato", tf(value="AB-12", pattern="[A-Z]{2}-\d{3}"))

    def test_mensagem_propria_substitui_a_padrao(self) -> None:
        from vform_runtime.validation import check

        self.assertEqual(check("TextField", {"value": "x", "validation": "email", "errorMessage": " Ops "}), "Ops")

    def test_padrao_invalido_ou_enorme_nao_derruba(self) -> None:
        from vform_runtime.validation import check

        self.assertIn("inválido", check("TextField", {"value": "x", "pattern": "("}))
        self.assertIn("longo demais", check("TextField", {"value": "x", "pattern": "a" * 300}))
        self.assertIn("longo demais", check("TextField", {"value": "x" * 20000}))

    def test_combo_radio_checkbox_e_data(self) -> None:
        from vform_runtime.validation import check

        self.assertIn("Selecione", check("ComboBox", {"required": True, "items": ["a"], "selectedIndex": -1}))
        self.assertIsNone(check("ComboBox", {"required": True, "items": ["a"], "selectedIndex": 0}))
        self.assertIn("Marque", check("CheckBox", {"required": True, "checked": False}))
        self.assertIsNone(check("CheckBox", {"required": False, "checked": False}))
        self.assertIn("2020-01-01", check("DatePicker", {"value": "2019-12-31", "minDate": "2020-01-01"}))
        self.assertIn("2020-12-31", check("DatePicker", {"value": "2021-01-01", "maxDate": "2020-12-31"}))

    def test_validate_mostra_o_erro_dispara_invalid_e_devolve_bool(self) -> None:
        h = Harness()
        h.load("""
            vistos = []

            @form.ema.on_invalid
            def ruim(ev):
                vistos.append(ev.message)

            assert form.ema.validate() is False
            form.ema.value = "ana@exemplo.com"
            assert form.ema.validate() is True
            assert vistos == ["Este campo é obrigatório."], vistos
        """)
        self.assertEqual(h.errors(), [])
        self.assertEqual(self.last(h)[("ema", "error")], "")  # a última validação passou

    def test_is_valid_nao_mexe_na_tela(self) -> None:
        h = Harness()
        h.load("assert form.ema.is_valid() is False")
        self.assertEqual(h.errors(), [])
        self.assertNotIn(("ema", "error"), self.last(h))

    def test_set_error_clear_error_e_set_required(self) -> None:
        h = Harness()
        h.load("""
            form.ema.set_error("Já existe")
            assert form.ema.error == "Já existe"
            form.ema.clear_error()
            form.ema.set_required(False)
            assert form.ema.validate() is True   # vazio e agora opcional
        """)
        self.assertEqual(h.errors(), [])

    def test_form_validate_valida_tudo_e_leva_o_foco_ao_primeiro_erro(self) -> None:
        h = Harness()
        h.load("""
            resultado = form.validate()
            assert resultado is False
            assert form.is_valid() is False
            form.clear_errors()
            assert form.ema.error == "" and form.chkAceito.error == ""
        """)
        self.assertEqual(h.errors(), [])
        self.assertEqual(h.of("command")[0], {"type": "command", "id": "ema", "name": "focus"})

    def test_form_validate_ignora_campos_ocultos_e_desabilitados(self) -> None:
        h = Harness()
        h.load("""
            form.ema.hide()
            form.chkAceito.disable()
            assert form.validate() is True
        """)
        self.assertEqual(h.errors(), [])

    def test_pedido_de_validacao_da_janela(self) -> None:
        h = Harness()
        h.load("")
        h.clear()
        h.rt.handle({"type": "event", "id": "ema", "name": "_validate", "args": {}})
        self.assertEqual(self.last(h)[("ema", "error")], "Este campo é obrigatório.")
        h.clear()
        h.sync("ema", "value", "ana@exemplo.com")
        h.rt.handle({"type": "event", "id": "ema", "name": "_validate", "args": {}})
        self.assertEqual(self.last(h)[("ema", "error")], "")

    def test_tipos_sem_validacao_dao_erro_claro(self) -> None:
        h = Harness()
        h.load("form.btnOk.validate()")
        self.assertIn("não tem o método 'validate'", h.errors()[0]["text"])


class MaskVectorsTest(unittest.TestCase):
    """Os mesmos casos de tests/fixtures/mask_vectors.json valem para o TypeScript (mask.test.ts)."""

    def test_vetores_compartilhados(self) -> None:
        from vform_runtime import mask

        data = json.loads((Path(__file__).resolve().parent.parent / "fixtures" / "mask_vectors.json").read_text(encoding="utf-8"))
        for v in data["format"]:
            self.assertEqual(mask.format_value(v["mask"], v["input"]), v["out"], v)
        for v in data["raw"]:
            self.assertEqual(mask.raw_value(v["mask"], v["text"]), v["out"], v)
        for v in data["complete"]:
            self.assertEqual(mask.is_complete(v["mask"], v["text"]), v["out"], v)


class V04ComponentsTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    def test_horario(self) -> None:
        h = Harness()
        h.load("""
            import datetime
            form.tp.set_time("08:05")
            assert form.tp.value == "08:05"
            form.tp.set_time(datetime.time(23, 59))
            assert form.tp.value == "23:59"
            form.tp.set_now()
            assert len(form.tp.value) == 5
        """)
        self.assertEqual(h.errors(), [])
        for bad in ("8:5", "24:00", "ab:cd", "08:60"):
            h = Harness()
            h.load(f"form.tp.set_time({bad!r})")
            self.assertIn("HH:MM", h.errors()[0]["text"], bad)

    def test_horario_fora_da_faixa_nao_passa_na_validacao(self) -> None:
        h = Harness()
        h.load("""
            form.tp.set_time("08:00")
            assert form.tp.validate() is False
            form.tp.set_time("12:00")
            assert form.tp.validate() is True
            form.tp.set_time("19:30")
            assert "18:00" in form.tp.error or form.tp.validate() is False
        """)
        self.assertEqual(h.errors(), [])

    def test_data_e_hora(self) -> None:
        h = Harness()
        h.load("""
            import datetime
            form.dtp.set_datetime("2026-03-01 14:30")
            assert form.dtp.value == "2026-03-01T14:30"
            form.dtp.set_datetime(datetime.datetime(2025, 12, 31, 23, 59, 30))
            assert form.dtp.value == "2025-12-31T23:59"
            form.dtp.set_now()
            assert "T" in form.dtp.value
            form.dtp.clear()
            assert form.dtp.value == ""
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.dtp.set_datetime('ontem')")
        self.assertIn("inválidas", h.errors()[0]["text"])

    def test_mascara(self) -> None:
        h = Harness()
        h.load("""
            form.mf.set_value("11999998888")
            assert form.mf.value == "(11) 99999-8888"
            assert form.mf.get_raw_value() == "11999998888"
            assert form.mf.validate() is True
            form.mf.set_value("119")
            assert form.mf.value == "(11) 9"
            assert form.mf.validate() is False
            form.mf.set_mask("###.###")
            assert form.mf.value == "119"
            form.mf.clear()
            assert form.mf.value == ""
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.mf.set_mask('#' * 200)")
        self.assertIn("longa demais", h.errors()[0]["text"])

    def test_multiselecao(self) -> None:
        h = Harness()
        h.load("""
            form.ms.select("a")
            form.ms.select("a")           # repetir não duplica
            form.ms.select("c")
            assert form.ms.selected_items == ["a", "c"]
            form.ms.deselect("a")
            form.ms.select_all()          # máximo 2
            assert form.ms.selected_items == ["a", "b"]
            form.ms.remove_item("a")      # sai da lista e das escolhas
            assert form.ms.selected_items == ["b"]
            form.ms.clear_selection()
            assert form.ms.selected_items == []
            form.ms.select("b")
            form.ms.clear()
            assert form.ms.items == [] and form.ms.selected_items == []
        """)
        self.assertEqual(h.errors(), [])

    def test_multiselecao_erros_claros(self) -> None:
        h = Harness()
        h.load("form.ms.select('zzz')")
        self.assertIn("não está na lista", h.errors()[0]["text"])
        h = Harness()
        h.load("form.ms.select('a')\nform.ms.select('b')\nform.ms.select('c')")
        self.assertIn("no máximo 2", h.errors()[0]["text"])

    def test_multiselecao_obrigatoria(self) -> None:
        h = Harness()
        h.load("form.ms.set_required(True)\nassert form.ms.validate() is False\nform.ms.select('a')\nassert form.ms.validate() is True")
        self.assertEqual(h.errors(), [])

    def test_cor(self) -> None:
        h = Harness()
        h.load("""
            form.cp.set_color("#FA0")
            assert form.cp.value == "#ffaa00"
            assert form.cp.get_rgb() == (255, 170, 0)
            form.cp.set_color("#00ff7f")
            assert form.cp.get_rgb() == (0, 255, 127)
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.cp.set_color('vermelho')")
        self.assertIn("cor inválida", h.errors()[0]["text"])

    def test_arquivo_open_pede_a_janela_e_get_path(self) -> None:
        h = Harness()
        h.load("form.fp.open()")
        self.assertEqual(h.of("command"), [{"type": "command", "id": "fp", "name": "pick_file"}])
        h = Harness()
        h.load("form.fp.set_required(True)\nassert form.fp.validate() is False\nassert form.fp.get_path() == '' and form.fp.get_paths() == [] and form.fp.exists() is False")
        self.assertEqual(h.errors(), [])
        # Caminhos escolhidos pelo usuário chegam por sync (a janela do Electron faz o resto).
        h = Harness()
        h.load("")
        h.sync("fp", "paths", [__file__, "outro"])
        h.load("""
            assert form.fp.get_path() == "" and form.fp.exists() is False   # recarregar zera o espelho
        """)
        self.assertEqual(h.errors(), [])
        rt = Harness()
        rt.rt.handle({"type": "load_form", "form": {"name": "Main", "title": "t", "width": 10, "height": 10}, "components": {"fp": {"type": "FilePicker", "props": {**COMMON, "value": __file__, "paths": [__file__, "x"], "multiple": True}}}, "script": "assert form.fp.get_path().endswith('test_runtime.py') and form.fp.exists() and len(form.fp.get_paths()) == 2", "script_name": "Main.py"})
        self.assertEqual([m for m in rt.sent if m["type"] == "console"], [])

    def test_arquivo_clear_zera_tudo(self) -> None:
        h = Harness()
        h.load("""
            form.fp.value = "a.txt"
            form.fp.clear()
            assert form.fp.value == "" and form.fp.get_paths() == []
        """)
        self.assertEqual(h.errors(), [])

    def test_navegacao(self) -> None:
        h = Harness()
        h.load("""
            form.nav.select_item("Dados")
            assert form.nav.selected_index == 1
            form.nav.add_item("Ajuda")
            form.nav.collapse()
            assert form.nav.collapsed is True
            form.nav.toggle()
            assert form.nav.collapsed is False
            form.nav.remove_item("Dados")   # o selecionado saiu
            assert form.nav.selected_index == -1
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.nav.select_item('x')")
        self.assertIn("não está na lista", h.errors()[0]["text"])


class AccordionScrollTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    def test_uma_secao_por_vez_por_padrao(self) -> None:
        h = Harness()
        h.load("""
            assert form.acd.expanded_indexes == [0]       # "primeira aberta" ao iniciar
            form.acd.expand(2)
            assert form.acd.expanded_indexes == [2]       # abrir outra fecha a anterior
            form.acd.toggle(2)
            assert form.acd.expanded_indexes == []
            form.acd.toggle(1)
            form.acd.collapse(1)
            form.acd.collapse(1)                          # fechar de novo não dá erro
            assert form.acd.expanded_indexes == []
        """)
        self.assertEqual(h.errors(), [])

    def test_varias_abertas(self) -> None:
        h = Harness()
        h.load("""
            assert form.acm.expanded_indexes == [0, 1, 2]   # "todas" abre tudo quando permite várias
            form.acm.collapse_all()
            form.acm.expand(2)
            form.acm.expand(0)
            assert form.acm.expanded_indexes == [0, 2]
            form.acm.expand_all()
            assert form.acm.expanded_indexes == [0, 1, 2]
        """)
        self.assertEqual(h.errors(), [])

    def test_expand_all_exige_varias_abertas(self) -> None:
        h = Harness()
        h.load("form.acd.expand_all()")
        self.assertIn("Permitir várias abertas", h.errors()[0]["text"])

    def test_indice_invalido_da_erro_claro(self) -> None:
        for code, word in (("form.acd.expand(9)", "não tem a seção 9"), ("form.acd.expand(-1)", "não tem a seção"), ("form.acd.expand('a')", "inteiro")):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_card_continua_recolhendo_sem_indice(self) -> None:
        h = Harness()
        h.load("form.crd.collapse()\nassert form.crd.collapsed is True\nform.crd.expand()\nassert form.crd.collapsed is False")
        self.assertEqual(h.errors(), [])

    def test_alteracoes_do_accordion_viram_patch(self) -> None:
        h = Harness()
        h.load("form.acd.expand(1)")
        self.assertEqual(self.last(h)[("acd", "expandedIndexes")], [1])

    def test_scroll_envia_comandos_depois_das_alteracoes(self) -> None:
        h = Harness()
        h.load("""
            form.scr.scroll_to(10, 250)
            form.scr.scroll_to_top()
            form.scr.scroll_to_bottom()
            assert form.scr.scroll_x == 5 and form.scr.scroll_y == 0
        """)
        self.assertEqual(h.errors(), [])
        cmds = [(c["x"], c["y"]) for c in h.of("command")]
        self.assertEqual(cmds, [(10, 250), (5, 0), (5, 10_000_000)])
        self.assertTrue(all(c["name"] == "scroll" for c in h.of("command")))

    def test_scroll_valida_numeros(self) -> None:
        for bad in ("form.scr.scroll_to('a', 1)", "form.scr.scroll_to(-5, 0)", "form.scr.scroll_to(True, 0)"):
            h = Harness()
            h.load(bad)
            self.assertEqual(len(h.errors()), 1, bad)


class DataViewVectorsTest(unittest.TestCase):
    """Os mesmos casos de tests/fixtures/dataview_vectors.json valem para o TypeScript (dataview.test.ts)."""

    def test_vetores_compartilhados(self) -> None:
        from vform_runtime import dataview

        data = json.loads((Path(__file__).resolve().parent.parent / "fixtures" / "dataview_vectors.json").read_text(encoding="utf-8"))
        for i, v in enumerate(data["views"]):
            self.assertEqual(dataview.view_indexes(data["rows"], v["sort"], v["desc"], v["filters"]), v["out"], f"visão {i}")
        for v in data["pages"]:
            self.assertEqual(dataview.page_count(v["total"], v["size"]), v["count"], v)
        for value, text in data["cells"]:
            self.assertEqual(dataview.cell_text(value), text, value)

    def test_csv_seguro_e_com_bom(self) -> None:
        import tempfile
        from vform_runtime import dataview

        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "dados.csv")
            n = dataview.write_csv(path, ["Nome", "Obs"], [["Ana", "=1+1"], ["Bruno; Jr", "ação"], ["C", "@cmd"], ["D", None]])
            self.assertEqual(n, 4)
            raw = Path(path).read_bytes()
            self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))  # BOM: o Excel acerta os acentos
            text = raw.decode("utf-8-sig")
            self.assertIn("Nome;Obs", text)
            self.assertIn("Ana;'=1+1", text)  # fórmula neutralizada
            self.assertIn('"Bruno; Jr";ação', text)  # separador dentro do texto vai entre aspas
            self.assertIn("C;'@cmd", text)
            with self.assertRaises(ValueError):
                dataview.write_csv(os.path.join(tmp, "nao_existe", "x.csv"), None, [])
            with self.assertRaises(ValueError):
                dataview.write_csv("", None, [])


class DataComponentsTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    DATA = '[["Bruno", 27], ["ana", 31], ["Carla", None], ["Davi", 5], ["Érica", 100]]'

    def test_set_data_e_leitura(self) -> None:
        h = Harness()
        h.load(f"""
            form.dg.set_data({self.DATA})
            assert form.dg.get_row(1) == ["ana", 31]
            assert form.dg.get_cell(0, "Idade") == 27
            form.dg.set_cell(2, 1, 40)
            form.dg.update_row(0, ["Bia", 1])
            assert form.dg.rows[0] == ["Bia", 1] and form.dg.get_cell(2, 1) == 40
            form.dg.add_row(["Zé", 9])
            assert len(form.dg.rows) == 6
        """)
        self.assertEqual(h.errors(), [])

    def test_ordenar_filtrar_paginar(self) -> None:
        h = Harness()
        h.load(f"""
            form.dg.set_data({self.DATA})
            form.dg.sort_by("Nome")
            assert [r[0] for r in form.dg.get_visible_data()] == ["ana", "Bruno", "Carla", "Davi", "Érica"]
            form.dg.sort_by(1, True)
            assert [r[1] for r in form.dg.get_visible_data()] == [100, 31, 27, 5, None]   # vazios no fim
            form.dg.filter("Nome", "A")
            assert [r[0] for r in form.dg.get_visible_data()] == ["Érica", "ana", "Davi", "Carla"]   # com "a", na ordem pela idade (decrescente)
            assert form.dg.get_page_count() == 2          # 4 linhas, 2 por página
            form.dg.set_page(1)
            form.dg.filter("Nome", "")                     # sem filtro
            assert form.dg.page == 0                        # mudar o filtro volta à 1ª página
            form.dg.filter(None, "bruno")
            assert len(form.dg.get_visible_data()) == 1
            form.dg.clear_filters()
            assert form.dg.get_page_count() == 3
        """)
        self.assertEqual(h.errors(), [])

    def test_selecao_e_remocao_corrigem_os_indices(self) -> None:
        h = Harness()
        h.load(f"""
            form.dg.set_data({self.DATA})
            form.dg.select_row(3)
            assert form.dg.get_selected_rows() == [3] and form.dg.get_selected_data() == [["Davi", 5]]
            form.dg.remove_row(1)                          # as de baixo sobem
            assert form.dg.get_selected_rows() == [2]
            form.dg.remove_row(2)                          # a selecionada saiu
            assert form.dg.get_selected_rows() == []
            form.dg.select_row(None)
            form.dg.clear()
            assert form.dg.rows == [] and form.dg.page == 0
        """)
        self.assertEqual(h.errors(), [])

    def test_erros_claros(self) -> None:
        for code, word in (
            ("form.dg.get_row(0)", "não tem linhas"),
            ("form.dg.set_data(5)", "lista de linhas"),
            ("form.dg.sort_by('Nada')", "não há a coluna"),
            ("form.dg.sort_by(9)", "coluna inválida"),
            ("form.dg.set_page(3)", "não tem a página"),
            ("form.dg.set_page('a')", "inteiro"),
        ):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_exportar_csv_do_que_esta_visivel_ou_de_tudo(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            visivel = os.path.join(tmp, "v.csv").replace(os.sep, "/")
            tudo = os.path.join(tmp, "t.csv").replace(os.sep, "/")
            h = Harness()
            h.load(f"""
                form.dg.set_data({self.DATA})
                form.dg.filter("Nome", "a")
                form.dg.sort_by("Nome")
                assert form.dg.export_csv("{visivel}") == 4
                assert form.dg.export_csv("{tudo}", True) == 5
            """)
            self.assertEqual(h.errors(), [])
            linhas = Path(visivel).read_text(encoding="utf-8-sig").splitlines()
            self.assertEqual(linhas, ["Nome;Idade", "ana;31", "Carla;", "Davi;5", "Érica;100"])
            self.assertEqual(len(Path(tudo).read_text(encoding="utf-8-sig").splitlines()), 6)

    def test_listview(self) -> None:
        h = Harness()
        h.load("""
            assert form.lv.get_selected_item() is None
            form.lv.select(1)
            assert form.lv.get_selected_item() == "b" and form.lv.selected_item == "b"
            form.lv.set_items(["x | y", "z"])
            assert form.lv.selected_index == -1 and form.lv.items == ["x | y", "z"]
            form.lv.add_item("w")
            form.lv.clear()
            assert form.lv.items == []
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.lv.select(9)")
        self.assertIn("não tem o item 9", h.errors()[0]["text"])

    def test_logviewer(self) -> None:
        h = Harness()
        h.load("""
            form.lg.info("começou")
            form.lg.warning("cuidado")
            form.lg.error("quebrou")
            assert [e["level"] for e in form.lg.entries] == ["info", "warning", "error"]
            assert len(form.lg.entries[0]["time"]) == 8
            for i in range(20):
                form.lg.append(f"linha {i}")
            assert len(form.lg.entries) == 10           # máximo de mensagens
            assert form.lg.entries[-1]["text"] == "linha 19"
            form.lg.filter_level("error")
            form.lg.clear()
            assert form.lg.entries == []
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.lg.append('x', 'grave')")
        self.assertIn("nível inválido", h.errors()[0]["text"])

    def test_error_continua_sendo_a_mensagem_dos_campos_com_validacao(self) -> None:
        h = Harness()
        h.load("assert form.ema.error == ''\nform.ema.set_error('x')\nassert form.ema.error == 'x'")
        self.assertEqual(h.errors(), [])

    def test_logviewer_exporta_txt_e_csv(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            txt = os.path.join(tmp, "l.txt").replace(os.sep, "/")
            csv_ = os.path.join(tmp, "l.csv").replace(os.sep, "/")
            h = Harness()
            h.load(f"""
                form.lg.info("a")
                form.lg.error("=cmd")
                assert form.lg.export("{txt}") == 2
                assert form.lg.export("{csv_}") == 2
                form.lg.scroll_to_end()
            """)
            self.assertEqual(h.errors(), [])
            self.assertIn("[ERROR] =cmd", Path(txt).read_text(encoding="utf-8"))
            self.assertIn("'=cmd", Path(csv_).read_text(encoding="utf-8-sig"))  # fórmula neutralizada
            self.assertEqual(h.of("command")[-1]["name"], "scroll")


class StructuresVectorsTest(unittest.TestCase):
    """Os mesmos casos de tests/fixtures/structures_vectors.json valem para o TypeScript (structures.test.ts)."""

    def test_vetores_compartilhados(self) -> None:
        from vform_runtime import structures as st

        data = json.loads((Path(__file__).resolve().parent.parent / "fixtures" / "structures_vectors.json").read_text(encoding="utf-8"))
        for case in data["tree"]:
            flat = st.parse_tree(case["nodes"])
            self.assertEqual([[n["text"], n["depth"], n["path"], n["has_children"]] for n in flat], case["flat"])
            for v in case["visible"]:
                self.assertEqual(st.visible_indexes(flat, set(v["expanded"])), v["out"])
        for case in data["points"]:
            self.assertEqual([[a, b] for a, b in st.parse_points(case["items"])], case["out"])
        for label, value, out in data["formatPoint"]:
            self.assertEqual(st.format_point(label, value), out)
        for case in data["props"]:
            self.assertEqual([[a, b] for a, b in st.parse_props(case["items"])], case["out"])
        for name, value, out in data["formatProp"]:
            self.assertEqual(st.format_prop(name, value), out)


class MenoresTest(unittest.TestCase):
    def test_on_resize_e_tamanho_do_formulario(self) -> None:
        h = Harness()
        h.load("""
            @form.on_resize
            def mudou(ev):
                form.lblInfo.text = f"{ev.width}x{ev.height}/{form.width}x{form.height}"
        """)
        h.rt.handle({"type": "event", "id": "__form__", "name": "resize", "args": {"width": 640, "height": 480}})
        self.assertEqual(h.errors(), [])
        self.assertTrue(any(c.get("value") == "640x480/640x480" for m in h.sent if m.get("type") == "patch" for c in m.get("changes", [])))

    def test_export_image_valida_o_arquivo_e_eventos_novos_existem(self) -> None:
        h = Harness()
        h.load("""
            for bad in ("grafico.jpg", "", 5):
                try:
                    form.cht.export_image(bad)
                except (ValueError, TypeError):
                    pass
                else:
                    raise AssertionError("aceitou " + repr(bad))
            form.cht.export_image("saida/g.png")
            seen = []
            form.txtNome.on_key_down(lambda ev: seen.append(ev.key))
            form.txtNome.on_submit(lambda ev: seen.append("s"))
            form.btnOk.on_mouse_enter(lambda: seen.append("m"))
        """)
        self.assertEqual(h.errors(), [])
        self.assertTrue(any(m.get("name") == "export_image" and m.get("path") == "saida/g.png" for m in h.sent if m.get("type") == "command"))


class TreeChartPropertyTest(unittest.TestCase):
    def test_arvore_expandir_selecionar_e_caminhos(self) -> None:
        h = Harness()
        h.load("""
            assert form.trv.expanded_paths == []
            form.trv.expand("Projeto")
            form.trv.expand("Projeto/Docs")
            assert form.trv.expanded_paths == ["Projeto", "Projeto/Docs"]
            form.trv.toggle("Projeto/Docs")
            form.trv.collapse("Projeto")
            assert form.trv.expanded_paths == []
            form.trv.select("Projeto/Docs/a.pdf")          # abre os pais para o nó ficar à vista
            assert form.trv.get_selected_node() == "Projeto/Docs/a.pdf"
            assert form.trv.expanded_paths == ["Projeto", "Projeto/Docs"]
            assert form.trv.get_children() == ["Projeto", "Morto"]
            assert form.trv.get_children("Projeto") == ["Projeto/Docs", "Projeto/Imagens"]
            form.trv.expand_all()
            form.trv.collapse_all()
            assert form.trv.expanded_paths == []
        """)
        self.assertEqual(h.errors(), [])

    def test_arvore_adicionar_e_remover(self) -> None:
        h = Harness()
        h.load("""
            novo = form.trv.add_node("Novo", "Projeto/Docs")
            assert novo == "Projeto/Docs/Novo"
            assert form.trv.nodes == ["Projeto", ">Docs", ">>a.pdf", ">>Novo", ">Imagens", "Morto"]
            raiz = form.trv.add_node("> Outra / pasta")     # ">" e "/" no texto são limpos
            assert raiz == "Outra - pasta"
            form.trv.select("Projeto/Docs/Novo")
            form.trv.remove_node("Projeto/Docs")            # leva os filhos junto e limpa a seleção
            assert form.trv.nodes == ["Projeto", ">Imagens", "Morto", "Outra - pasta"]
            assert form.trv.get_selected_node() is None
            assert all("Docs" not in p for p in form.trv.expanded_paths)
            form.trv.clear()
            assert form.trv.nodes == []
        """)
        self.assertEqual(h.errors(), [])

    def test_arvore_erros_claros(self) -> None:
        for code, word in (
            ("form.trv.expand('Nada')", "não tem o nó"),
            ("form.trv.add_node('x', 'Nada')", "não tem o nó"),
            ("form.trv.add_node('')", "vazio"),
            ("form.trv.add_node('Docs', 'Projeto')", "já existe"),
            ("form.trv.remove_node('Nada')", "não tem o nó"),
        ):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_grafico(self) -> None:
        h = Harness()
        h.load("""
            assert form.cht.get_data() == [("Jan", 10), ("Fev", 25)]
            form.cht.set_data({"A": 1, "B": 2.5})
            form.cht.add_data("C", 3)
            assert form.cht.data == ["A: 1", "B: 2.5", "C: 3"]
            form.cht.set_data([("X", 5), ["Y", 6]])
            form.cht.set_title("Meu gráfico")
            assert form.cht.title == "Meu gráfico"
            form.cht.clear()
            assert form.cht.get_data() == []
        """)
        self.assertEqual(h.errors(), [])

    def test_grafico_erros_claros(self) -> None:
        for code, word in (
            ("form.cht.set_data({'A': 'x'})", "deve ser um número"),
            ("form.cht.set_data({'A': True})", "deve ser um número"),
            ("form.cht.set_data([1, 2])", "dicionário"),
            ("form.cht.add_data('', 3)", "vazio"),
            ("form.cht.set_data({str(i): i for i in range(2000)})", "pontos demais"),
        ):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_propriedades(self) -> None:
        h = Harness()
        h.load("""
            assert form.pg.get_properties() == {"Nome": "Meu", "Larg": 640, "Ativo": True}
            assert form.pg.get_value("Larg") == 640 and form.pg.get_value("Nada", "padrão") == "padrão"
            form.pg.set_value("Larg", 800)
            form.pg.set_value("Novo", 2.5)
            assert form.pg.items == ["Nome = Meu", "Larg = 800", "Ativo = true", "Novo = 2.5"]
            form.pg.set_properties({"Tema": "claro", "Backup": False, "Fonte": 12})
            assert form.pg.get_properties() == {"Tema": "claro", "Backup": False, "Fonte": 12}
        """)
        self.assertEqual(h.errors(), [])
        for code, word in (("form.pg.set_value('so um')", "nome e do valor"), ("form.pg.set_value('', 1)", "vazio"), ("form.pg.set_properties(5)", "dicionário")):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_set_value_do_masked_field_continua_igual(self) -> None:
        h = Harness()
        h.load("form.mf.set_value('11999998888')\nassert form.mf.value == '(11) 99999-8888'")
        self.assertEqual(h.errors(), [])


class MediaComponentsTest(unittest.TestCase):
    def last(self, h: Harness) -> dict:
        return {(c["id"], c["prop"]): c["value"] for m in h.of("patch") for c in m["changes"]}

    def test_imagem_zoom_giro_e_ajuste(self) -> None:
        h = Harness()
        h.load("""
            form.iv.set_source("fotos/a.jpg")
            form.iv.zoom_in()
            assert form.iv.fit == "actual" and form.iv.zoom == 125
            form.iv.zoom_out(); form.iv.zoom_out(); form.iv.zoom_out()
            assert form.iv.zoom == 50
            for _ in range(30):
                form.iv.zoom_out()
            assert form.iv.zoom == 10                      # limite mínimo
            form.iv.rotate(90); form.iv.rotate(-180)
            assert form.iv.rotation == 270
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("""
            form.iv.zoom_in(); form.iv.rotate(90); form.iv.fit()      # fit() ajusta; fit (sem parênteses) é o modo atual
            assert form.iv.fit == "fit" and form.iv.fit.upper() == "FIT"
            form.iv.reset_view()
            assert (form.iv.fit, form.iv.zoom, form.iv.rotation) == ("fit", 100, 0)
            form.iv.set_source("x.png"); form.iv.clear()
            assert form.iv.source == ""
        """)
        self.assertEqual(h.errors(), [])
        for code, word in (("form.iv.rotate(45)", "múltiplo de 90"), ("form.iv.set_source('')", "não vazio"), ("form.iv.set_source(5)", "não vazio")):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_caminho_absoluto_definido_pelo_script_e_autorizado(self) -> None:
        h = Harness()
        h.load("""
            form.iv.set_source("fotos/relativo.png")                 # relativo: nada a autorizar
            form.iv.set_source("C:/Users/x/foto.png")
            form.gal.add_image("D:/album/1.jpg")
            form.gal.add_image("rel.jpg")
            form.vd.set_source("/home/x/v.mp4")
        """)
        self.assertEqual(h.errors(), [])
        allowed = [m["path"] for m in h.of("allow_path")]
        self.assertEqual(allowed, ["C:/Users/x/foto.png", "D:/album/1.jpg", "/home/x/v.mp4"] if os.name != "nt" else ["C:/Users/x/foto.png", "D:/album/1.jpg"])

    def test_galeria(self) -> None:
        h = Harness()
        h.load("""
            form.gal.add_image("a.png"); form.gal.add_image("b.png"); form.gal.add_image("c.png")
            form.gal.next()
            assert form.gal.selected_index == 0           # sem seleção: vai para a primeira
            form.gal.next(); form.gal.next(); form.gal.next()
            assert form.gal.selected_index == 0           # volta ao início
            form.gal.previous()
            assert form.gal.selected_index == 2           # antes da primeira: a última
            form.gal.select(1)
            form.gal.remove_image("a.png")                # as de baixo sobem
            assert form.gal.selected_index == 0 and form.gal.images == ["b.png", "c.png"]
            form.gal.remove_image("b.png")                # a selecionada saiu
            assert form.gal.selected_index == -1
            form.gal.clear()
            assert form.gal.images == []
            form.gal.next()                                # lista vazia: nada acontece
        """)
        self.assertEqual(h.errors(), [])
        for code, word in (("form.gal.select(0)", "não tem a imagem"), ("form.gal.remove_image('z.png')", "não está na galeria")):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_players_enviam_comandos_e_leem_o_estado(self) -> None:
        h = Harness()
        h.load("""
            form.au.play(); form.au.pause(); form.au.stop()
            form.au.seek(12.5)
            form.au.set_volume(40)
            assert form.au.volume == 40
            assert form.au.get_duration() == 0.0 and form.au.get_current_time() == 0.0
            assert form.vd.get_duration() == 12.5 and form.vd.get_current_time() == 3.0
            form.vd.set_source("v.mp4")                    # arquivo novo: recomeça do zero
            assert form.vd.get_duration() == 0.0
        """)
        self.assertEqual(h.errors(), [])
        cmds = [(c["action"], c.get("value")) for c in h.of("command") if c["name"] == "media"]
        self.assertEqual(cmds, [("play", None), ("pause", None), ("stop", None), ("seek", 12.5), ("volume", 0.4)])
        for code, word in (("form.au.set_volume(150)", "0 a 100"), ("form.au.set_volume(-1)", "pelo menos 0"), ("form.au.seek(-3)", "pelo menos 0"), ("form.au.seek('a')", "deve ser um número")):
            h = Harness()
            h.load(code)
            self.assertIn(word, h.errors()[0]["text"], code)

    def test_lista_de_arquivos(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            real = os.path.join(tmp, "dados.txt")
            Path(real).write_text("12345", encoding="utf-8")
            real = real.replace(os.sep, "/")
            h = Harness()
            h.load(f"""
                form.fl.add_file("{real}")
                form.fl.add_file("{real}")                       # repetido: ignorado
                form.fl.add_file("C:/nao/existe.pdf")
                assert len(form.fl.get_files()) == 2
                info = form.fl.infos
                assert info[0] == {{"name": "dados.txt", "ext": "txt", "size": 5, "exists": True}}
                assert info[1]["exists"] is False and info[1]["ext"] == "pdf"
                form.fl.remove_file("C:/nao/existe.pdf")
                assert form.fl.get_files() == ["{real}"] and len(form.fl.infos) == 1
                form.fl.clear()
                assert form.fl.files == [] and form.fl.infos == []
            """)
            self.assertEqual(h.errors(), [])

    def test_lista_de_arquivos_le_os_tamanhos_ao_carregar(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            real = os.path.join(tmp, "a.bin").replace(os.sep, "/")
            Path(real).write_bytes(b"x" * 2048)
            rt = Harness()
            rt.rt.handle({"type": "load_form", "form": {"name": "M", "title": "t", "width": 10, "height": 10}, "components": {"fl": {"type": "FileList", "props": {**COMMON, "files": [real], "infos": [], "selectedIndexes": []}}}, "script": "", "script_name": "M.py"})
            infos = [c["value"] for m in rt.sent if m["type"] == "patch" for c in m["changes"] if c["prop"] == "infos"]
            self.assertEqual(infos[-1][0]["size"], 2048)

    def test_area_de_soltar(self) -> None:
        h = Harness()
        h.load("""
            assert form.dz.get_files() == []
            form.dz.set_filters("png, jpg")
            assert form.dz.filters == "png, jpg"
            form.dz.files = ["C:/a.png"]
            assert form.dz.get_files() == ["C:/a.png"]
            form.dz.clear()
            assert form.dz.get_files() == []
        """)
        self.assertEqual(h.errors(), [])
        h = Harness()
        h.load("form.dz.set_filters('x' * 300)")
        self.assertIn("longa demais", h.errors()[0]["text"])
