import json
import os

ARQUIVO = "tarefas.json"


def salvar():
    with open(ARQUIVO, "w", encoding="utf-8") as arquivo:
        json.dump(list(form.lstTarefas.items), arquivo, ensure_ascii=False)


def contar():
    form.lblTotal.text = "Tarefas: " + str(len(form.lstTarefas.items))


@form.on_load
def ao_abrir():
    if os.path.exists(ARQUIVO):
        with open(ARQUIVO, encoding="utf-8") as arquivo:
            form.lstTarefas.items = json.load(arquivo)
    contar()
    form.txtTarefa.focus()


@form.btnAdicionar.on_click
def adicionar():
    texto = form.txtTarefa.value.strip()
    if not texto:
        return
    form.lstTarefas.add_item(texto)
    form.txtTarefa.value = ""
    form.txtTarefa.focus()
    salvar()
    contar()


@form.txtTarefa.on_submit
def apertou_enter():
    adicionar()


@form.btnRemover.on_click
def remover():
    posicao = form.lstTarefas.selected_index
    if posicao < 0:
        app.show_message("Clique numa tarefa da lista primeiro.")
        return
    form.lstTarefas.remove_at(posicao)
    salvar()
    contar()
