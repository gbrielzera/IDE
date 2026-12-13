@form.btnCadastrar.on_click
def cadastrar():
    if not form.validate():
        return  # os erros já aparecem junto de cada campo

    form.dgContatos.add_row([
        form.txtNome.value,
        form.txtEmail.value,
        form.cbCidade.selected_item,
    ])
    form.txtNome.reset()   # reset() volta o campo a como foi desenhado
    form.txtEmail.reset()
    form.cbCidade.reset()
    form.txtNome.focus()


@form.btnExportar.on_click
def exportar():
    quantos = form.dgContatos.export_csv("contatos.csv")
    app.show_message(f"{quantos} contato(s) gravado(s) em contatos.csv, na pasta do projeto.")
