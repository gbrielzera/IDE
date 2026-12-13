@form.on_load
def ao_abrir():
    form.txtNome.focus()


@form.btnOla.on_click
def cumprimentar():
    nome = form.txtNome.value.strip()
    if nome:
        form.lblResposta.text = "Olá, " + nome + "!"
    else:
        form.lblResposta.text = "Digite o seu nome primeiro."


@form.txtNome.on_submit
def apertou_enter():
    cumprimentar()
