@form.btnCalcular.on_click
def calcular():
    a = form.numA.value
    b = form.numB.value
    operacao = form.cbOperacao.selected_item

    if operacao == "+":
        resultado = a + b
    elif operacao == "-":
        resultado = a - b
    elif operacao == "×":
        resultado = a * b
    else:
        if b == 0:
            form.lblResultado.text = "Não dá para dividir por zero."
            return
        resultado = a / b

    # duas casas, com vírgula, como no Brasil
    form.lblResultado.text = "Resultado: " + f"{resultado:.2f}".replace(".", ",")
