totais = {}  # categoria -> quanto foi gasto


def mostrar():
    form.chtGastos.set_data(totais)
    total = sum(totais.values())
    form.lblTotal.text = "Total: R$ " + f"{total:.2f}".replace(".", ",")


@form.btnLancar.on_click
def lancar():
    valor = form.numValor.value
    if valor <= 0:
        app.show_message("Digite um valor maior que zero.")
        return
    categoria = form.cbCategoria.selected_item
    totais[categoria] = totais.get(categoria, 0) + valor
    mostrar()
    form.numValor.value = 0


@form.btnLimpar.on_click
def limpar():
    totais.clear()
    mostrar()
