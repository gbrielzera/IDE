import { REGISTRY } from '@shared/registry'

// Dicionário em linguagem simples: o que cada componente é, para que serve e como usar no código Python.
// Texto pensado para quem não programa: sem jargão, com exemplos curtos que dá para copiar.

export interface ComponentHelp {
  /** Uma frase: o que é. */
  resumo: string
  /** Quando usar. */
  paraQue: string
  /** Exemplo de código pronto (usa o ID de exemplo mostrado no próprio texto). */
  exemplo: string
}

/** Textos de ajuda de cada componente, vindos do Component Registry (campo `help`). */
export const COMPONENT_HELP: Record<string, ComponentHelp> = Object.fromEntries(REGISTRY.components.map((c) => [c.type, c.help]))

export interface Term {
  nome: string
  explicacao: string
  exemplo?: string
}

export const TERMS: Term[] = [
  {
    nome: 'Formulário (form)',
    explicacao: 'A janela que você está desenhando. No código, "form" dá acesso a todos os componentes dela pelo ID.',
    exemplo: 'form.txtNome.value'
  },
  {
    nome: 'ID',
    explicacao:
      'O nome que você dá a um componente para falar com ele no código. Use letras, números e _, sem espaços e sem começar por número. Dica: prefixos como btn, txt, lbl ajudam a lembrar o tipo.',
    exemplo: 'btnSalvar, txtNome, lblResultado'
  },
  {
    nome: 'Identidade interna (uid)',
    explicacao:
      'Cada componente tem, por trás do ID, um código interno que nunca muda (você não precisa mexer nele). Por isso renomear o ID não "recria" o componente: a seleção, o histórico de desfazer e o que você está editando continuam valendo. Cópias ganham um uid novo. Projetos antigos recebem os uids ao abrir (o original fica salvo como .bak na primeira gravação).',
    exemplo: 'form.btnSalvar  # o ID (btnSalvar) pode mudar; o uid, não'
  },
  {
    nome: 'Propriedade',
    explicacao: 'Uma característica do componente que você pode ler ou mudar: o texto, a cor, se está visível...',
    exemplo: 'form.btnOk.text = "Enviar"'
  },
  {
    nome: 'Evento',
    explicacao:
      'Algo que acontece na tela e que o seu código pode "escutar": um clique, uma mudança no campo. Para reagir, escreva uma função com @form.<id>.on_<evento>. Dar dois cliques no componente já cria a função para você.',
    exemplo: '@form.btnOk.on_click\ndef ao_clicar():\n    ...'
  },
  {
    nome: 'Função (def)',
    explicacao: 'Um bloquinho de código com nome. O que está recuado (com espaços) embaixo do "def" faz parte dela.',
    exemplo: 'def ao_clicar():\n    print("oi")'
  },
  {
    nome: 'app',
    explicacao: 'Controla a janela em execução: mudar o título, mostrar uma mensagem, abrir outra tela ou fechar.',
    exemplo: 'app.show_message("Pronto!")\napp.title = "Meu programa"\napp.open_form("Tela2")\napp.close()'
  },
  {
    nome: 'print',
    explicacao: 'Escreve um texto no Console da IDE. Ótimo para descobrir o que o programa está fazendo.',
    exemplo: 'print("valor:", form.txtNome.value)'
  },
  {
    nome: 'on_load',
    explicacao: 'Função que roda sozinha quando a janela termina de abrir. Boa para preparar listas e textos iniciais.',
    exemplo: '@form.on_load\ndef ao_abrir():\n    form.cbUF.add_item("SP")'
  },
  {
    nome: 'on_resize',
    explicacao: 'Função que roda quando o usuário muda o tamanho da janela. ev.width e ev.height trazem o tamanho novo; form.width e form.height também.',
    exemplo: '@form.on_resize\ndef mudou(ev):\n    print(ev.width, ev.height)'
  }
]

/** Um trecho de um guia: parágrafo, passo de lista, código ou aviso. */
export interface Block {
  tipo: 'p' | 'li' | 'code'
  texto: string
}

export interface Guide {
  id: string
  titulo: string
  blocos: Block[]
}

/**
 * Guias de uso. Esta lista alimenta o dicionário (F1) E o manual (Manual.chm): ao criar ou mudar uma
 * funcionalidade, atualize o guia correspondente aqui e rode `npm run manual` (um teste falha se o manual ficar velho).
 */
export const GUIDES: Guide[] = [
  {
    id: 'primeiros-passos',
    titulo: 'Primeiros passos',
    blocos: [
      { tipo: 'p', texto: 'O VForm IDE monta janelas (formulários) arrastando componentes, e a lógica é escrita em Python.' },
      { tipo: 'li', texto: 'Arquivo → Novo projeto: escolha uma pasta vazia. O projeto nasce com a tela "Main".' },
      { tipo: 'li', texto: 'Arraste componentes da lista da esquerda para a janela, ou dê dois cliques num item da lista.' },
      { tipo: 'li', texto: 'Dê um ID a cada componente no painel Propriedades (por exemplo btnSalvar). É com o ID que o código fala com ele.' },
      { tipo: 'li', texto: 'Dê dois cliques num componente: a IDE cria a função do evento dele e abre o código.' },
      { tipo: 'li', texto: 'Aperte F5 para executar. Salvar é Ctrl+S (ou ligue "Salvar automaticamente" no menu Arquivo).' }
    ]
  },
  {
    id: 'exemplos',
    titulo: 'Exemplos prontos',
    blocos: [
      { tipo: 'p', texto: 'A IDE vem com 5 programas simples na pasta "exemplos". Abra com Arquivo → Abrir projeto, escolha a pasta do exemplo e aperte F5. No manual (VForm.chm), a seção "Exemplos" mostra a tela, os componentes e o código de cada um.' },
      { tipo: 'li', texto: '1-saudacao: ler um campo, escrever num rótulo, reagir ao clique e ao Enter.' },
      { tipo: 'li', texto: '2-calculadora: campos numéricos, caixa de seleção e como evitar a divisão por zero.' },
      { tipo: 'li', texto: '3-tarefas: lista que acrescenta e remove itens e grava tudo num arquivo.' },
      { tipo: 'li', texto: '4-contatos: validação de campos, tabela (DataGrid) e exportação para o Excel.' },
      { tipo: 'li', texto: '5-gastos: soma por categoria com gráfico.' },
      { tipo: 'p', texto: 'Quer mexer num exemplo? Copie a pasta para os seus documentos antes: reinstalar a IDE substitui os originais.' }
    ]
  },
  {
    id: 'telas',
    titulo: 'Várias telas e navegação',
    blocos: [
      { tipo: 'p', texto: 'Um projeto pode ter quantas telas quiser. Cada tela tem seu layout (.form.json) e seu código (.py).' },
      { tipo: 'li', texto: 'Criar: botão "+ tela" ao lado das abas, ou Arquivo → Nova tela. O nome vira o nome dos arquivos e não pode se repetir.' },
      { tipo: 'li', texto: 'Trocar: clique nas abas da tela (layout e código de cada uma).' },
      { tipo: 'li', texto: 'Remover: Arquivo → Remover tela atual. Os arquivos não são apagados: ao salvar ganham o final .removido, e você pode recuperá-los.' },
      { tipo: 'p', texto: 'Para ir de uma tela para outra enquanto o programa roda, use app.open_form com o nome da tela:' },
      { tipo: 'code', texto: '@form.btnProximo.on_click\ndef ir():\n    app.open_form("Tela2")' },
      { tipo: 'p', texto: 'A tela nova substitui a atual na mesma janela, e o código da tela anterior deixa de rodar. Se o nome não existir, o Console mostra um erro com a lista de telas do projeto.' }
    ]
  },
  {
    id: 'editar-texto',
    titulo: 'Editar o texto de um componente',
    blocos: [
      { tipo: 'li', texto: 'Selecione o componente e aperte F2: uma caixa aparece em cima dele. Enter confirma e Esc cancela.' },
      { tipo: 'li', texto: 'Ou clique com o botão direito no componente e escolha "Editar texto".' },
      { tipo: 'p', texto: 'Funciona nos componentes que têm texto: Label, Button e CheckBox. Ctrl+Z desfaz a mudança.' },
      { tipo: 'p', texto: 'O menu do botão direito também tem Abrir código, Recortar, Copiar, Colar, Duplicar, Excluir e o dicionário. Clicando no fundo do formulário ele oferece Colar.' }
    ]
  },
  {
    id: 'codigo',
    titulo: 'Escrevendo o código',
    blocos: [
      { tipo: 'p', texto: 'No código, "form" dá acesso aos componentes pelo ID, e "app" controla a janela.' },
      { tipo: 'code', texto: '@form.btnOk.on_click\ndef ao_clicar():\n    form.lblInfo.text = "Olá, " + form.txtNome.value' },
      { tipo: 'li', texto: 'Digite "form." e a lista de IDs aparece; depois do ID, aparecem as propriedades e ações dele.' },
      { tipo: 'li', texto: 'IDs ou propriedades que não existem ganham um aviso sublinhado na linha.' },
      { tipo: 'li', texto: 'Renomear um ID no painel Propriedades atualiza o código automaticamente (e Desfazer volta o código também).' },
      { tipo: 'p', texto: 'Ações que quase todo componente entende (cada tipo só oferece as que fazem sentido para ele):' },
      { tipo: 'code', texto: 'form.btnSalvar.hide()          # esconde  (show() mostra)\nform.btnSalvar.disable()       # desabilita  (enable() habilita)\nform.txtNome.focus()           # leva o cursor para o campo\nform.btnSalvar.set_tooltip("Grava os dados")\nform.btnSalvar.set_position(20, 300)\nform.btnSalvar.set_size(120, 32)\nform.txtNome.reset()           # volta a como foi desenhado (não mexe em posição e tamanho)' },
      { tipo: 'li', texto: 'Erros do programa em execução aparecem no Console; clicar na linha do erro leva ao código.' }
    ]
  },
  {
    id: 'eventos',
    titulo: 'Eventos: click, input, change, focus e blur',
    blocos: [
      { tipo: 'p', texto: 'Um evento é algo que acontece na tela e que o seu código pode escutar com @form.<id>.on_<evento>. Cada componente só oferece os eventos que fazem sentido para ele (aparecem no autocompletar).' },
      { tipo: 'li', texto: 'on_click: o usuário clicou (botões, rótulos, painéis...).' },
      { tipo: 'li', texto: 'on_input: acontece ENQUANTO o usuário edita: a cada tecla em campos de texto, de senha e com máscara, ao digitar um número, a cada passo ao arrastar um Slider. ev.value traz o que há até agora.' },
      { tipo: 'li', texto: 'on_change: acontece quando a edição TERMINA. Em campos de texto, senha e máscara: o usuário sai do campo (ou aperta Enter) com um valor diferente do que tinha ao entrar. No Slider: solta o botão ou confirma pelo teclado. No NumericField: Enter, sair do campo ou setinhas. Em caixas de marcar, listas e escolhas: na hora da escolha.' },
      { tipo: 'li', texto: 'on_focus e on_blur: o componente ganhou ou perdeu o foco do teclado (clique ou Tab). on_blur vem depois de on_change quando os dois acontecem ao sair de um campo.' },
      { tipo: 'li', texto: 'Mudanças feitas pelo seu próprio código (form.txt.value = "x") não disparam eventos: só o que o usuário faz. Assim um handler nunca provoca a si mesmo em laço.' },
      { tipo: 'li', texto: 'Dica: para reagir a cada tecla (busca ao vivo, contador de caracteres) use on_input; para gravar ou calcular com o valor final, use on_change.' },
      { tipo: 'code', texto: '@form.txtBusca.on_input\ndef buscando(ev):\n    form.lblContador.text = str(len(ev.value)) + " caracteres"\n\n@form.txtBusca.on_change\ndef terminou(ev):\n    print("valor final:", ev.value)' },
      { tipo: 'p', texto: 'Atenção (mudança de versão): em campos de texto, on_change antes disparava a cada tecla. Agora isso é on_input; troque o decorador nos scripts antigos que precisam reagir tecla a tecla.' }
    ]
  },
  {
    id: 'dados',
    titulo: 'Dados: DataGrid, ListView e LogViewer',
    blocos: [
      { tipo: 'li', texto: 'DataGrid: tabela de dados. Dê os títulos em "Colunas" e carregue os dados pelo código com set_data([["Ana", 31], ["Bruno", 27]]). O usuário ordena clicando no cabeçalho (1º clique crescente, 2º decrescente, 3º sem ordem), filtra nos campos de filtro, muda de página e edita células com dois cliques (se ligado).' },
      { tipo: 'li', texto: 'As linhas são sempre identificadas pelo número nos DADOS (a primeira é 0), mesmo com a tela ordenada ou filtrada: get_selected_rows() e os eventos trazem esses números. Ordenar e filtrar só mudam o que aparece; os dados não saem do lugar.' },
      { tipo: 'li', texto: 'Ordem: números como números; o resto como texto, sem diferenciar maiúsculas; vazios sempre no fim. Para ordenar "10" depois de "9", guarde números, não textos.' },
      { tipo: 'li', texto: 'export_csv("clientes.csv") grava o que está visível (filtros e ordem); export_csv("todos.csv", True) grava tudo. O arquivo abre no Excel (separador ; e acentos certos). Textos que começam com =, +, - ou @ ganham um apóstrofo na frente para não virarem fórmula.' },
      { tipo: 'li', texto: 'Limite: a grade aceita até uns 3 MB de dados de uma vez. Com mais que isso, filtre antes ou mostre só uma parte.' },
      { tipo: 'li', texto: 'ListView: itens de duas linhas. Escreva "Título | detalhe" em cada item. Aceita seleção única ou múltipla (Ctrl). select(1) escolhe pelo número; on_change e on_double_click avisam.' },
      { tipo: 'li', texto: 'LogViewer: uma janela de mensagens com hora e cor por nível. info(), warning(), error() e append(texto, nivel) acrescentam; passando do máximo as mais antigas saem. O usuário filtra por nível; export("log.txt") grava (ou .csv).' },
      { tipo: 'code', texto: 'form.dgClientes.set_data(buscar_clientes())\nform.dgClientes.sort_by("Nome")\nform.dgClientes.filter("Cidade", "sao")\nprint(form.dgClientes.get_selected_data())\nform.dgClientes.export_csv("clientes.csv")' }
    ]
  },
  {
    id: 'arvore-grafico-propriedades',
    titulo: 'TreeView, Chart e PropertyGrid',
    blocos: [
      { tipo: 'li', texto: 'TreeView: uma árvore que abre e fecha. Em "Nós", escreva um por linha e use > no começo para marcar os filhos (> é filho, >> é filho de filho). Cada nó tem um caminho, como "Projeto/Documentos"; é com ele que o código fala: add_node("a.txt", "Projeto"), remove_node(caminho), expand, collapse, toggle, select (abre os pais para o nó ficar à vista), get_selected_node(), get_children(). Evite "/" no texto de um nó (ele é trocado por "-"). O teclado funciona: setas para cima e para baixo, → abre, ← fecha ou volta ao pai.' },
      { tipo: 'li', texto: 'Chart: barras, linha, área, pizza ou rosca. Em "Dados" escreva "Rótulo: valor", um por linha. Pelo código: set_data({"Jan": 10, "Fev": 25}) (ou lista de pares), add_data(rótulo, valor), get_data(), clear(), set_title(texto). Na pizza e na rosca só valores positivos viram fatias. Clicar numa barra, ponto ou fatia dispara on_point_click; clicar na legenda, on_legend_click.' },
      { tipo: 'li', texto: 'PropertyGrid: uma lista "nome e valor" editável, como o painel de propriedades da IDE. Em "Propriedades" escreva "nome = valor"; o tipo é deduzido do texto (true/false vira sim/não, 12 e 2.5 viram números, o resto é texto), e o usuário edita com o controle certo. on_change traz ev.property e ev.value; get_properties() devolve um dicionário, set_value(nome, valor) muda ou cria, set_properties(dicionário) troca tudo.' },
      { tipo: 'code', texto: 'form.chtVendas.set_data({"Jan": 10, "Fev": 25.5})\nform.trvArquivos.select(form.trvArquivos.add_node("novo.txt", "Projeto"))\nprint(form.pgConfig.get_value("Largura", 640))' }
    ]
  },
  {
    id: 'midia',
    titulo: 'Mídia: imagens, áudio, vídeo e arquivos',
    blocos: [
      { tipo: 'li', texto: 'Image e ImageViewer mostram imagens (png, jpg, gif, webp, bmp, svg). Em "Arquivo de imagem" escreva o caminho a partir da pasta do projeto, como img/logo.png. ImageViewer ainda dá zoom (zoom_in, zoom_out), giro (rotate(90)), ajuste (fit() ou "Ajuste" no painel) e reset_view().' },
      { tipo: 'li', texto: 'ImageGallery: miniaturas clicáveis (add_image, remove_image, select, next, previous). AudioPlayer e VideoPlayer: play(), pause(), stop(), seek(segundos), set_volume(0 a 100), get_duration() e get_current_time(); eventos play, pause, ended e error (o vídeo ainda tem time_update).' },
      { tipo: 'li', texto: 'FileList mostra arquivos com nome, tipo e tamanho (add_file, remove_file, get_files, refresh); arquivo que não existe aparece riscado. FileDropZone recebe arquivos arrastados do Windows e recusa o que não for do tipo ("Extensões aceitas"), do tamanho ou da quantidade permitidos: on_drop traz ev.paths e on_reject traz ev.file e ev.reason (tipo, tamanho, quantidade).' },
      { tipo: 'li', texto: 'Segurança: os arquivos do FORMULÁRIO só podem ficar dentro da pasta do projeto (nada de .. nem de caminho completo ou link para fora). Quando é o seu CÓDIGO que define o arquivo (form.iv.set_source("C:/fotos/a.png"), add_image, add_file...), o caminho completo vale, porque o código é seu. A página da janela nunca recebe o caminho: só um endereço temporário.' },
      { tipo: 'li', texto: 'Se o arquivo não carrega (não existe, está fora do projeto, formato não suportado ou estragado), o componente mostra um aviso e dispara on_error com ev.message. O vídeo depende do formato e do codec; teste os seus arquivos.' },
      { tipo: 'code', texto: '@form.dzImportar.on_drop\ndef recebeu(ev):\n    for caminho in ev.paths:\n        form.flArquivos.add_file(caminho)\n        form.galFotos.add_image(caminho)   # o caminho completo está autorizado: o código o escolheu' }
    ]
  },
  {
    id: 'editores',
    titulo: 'PDF, texto formatado e editor de código',
    blocos: [
      { tipo: 'li', texto: 'PdfViewer mostra um PDF da pasta do projeto, uma página por vez, com barra de navegação e zoom. Métodos: open(caminho), next_page(), previous_page(), go_to_page(n), zoom_in(), zoom_out(), get_page_count(). Eventos: on_load (ev.pages), on_page_change (ev.page, quando o usuário navega) e on_error.' },
      { tipo: 'li', texto: 'RichTextEditor é um editor com negrito, itálico, sublinhado, listas, títulos e links. O conteúdo é HTML, mas só marcações seguras são aceitas: scripts, imagens, estilos e eventos são sempre removidos, e links só valem para http, https e mailto. Ao colar, entra só o texto.' },
      { tipo: 'li', texto: 'No código do RichTextEditor: set_text(texto), get_text(), get_html(), get_markdown(), insert_text(texto), insert_link(endereço) e clear(). Eventos: on_input (a cada edição) e on_change (ao sair do campo com o conteúdo diferente).' },
      { tipo: 'li', texto: 'CodeEditor é o mesmo motor do editor da IDE: realce de cores, números de linha e desfazer. Escolha a linguagem (python, json, sql, html...) e o tema em Propriedades, ou use set_language() e set_theme(). Métodos: set_value(), get_value(), insert_text() e format() (JSON ganha recuo; as outras linguagens perdem espaços sobrando no fim das linhas).' },
      { tipo: 'code', texto: '@form.btnFormatar.on_click\ndef formatar():\n    form.codJson.set_language("json")\n    form.codJson.format()\n    form.rteNota.set_text("Salvo!")\n    print(form.rteNota.get_markdown())' }
    ]
  },
  {
    id: 'webview',
    titulo: 'WebView: páginas da internet no formulário',
    blocos: [
      { tipo: 'p', texto: 'O WebView mostra uma página da internet dentro do formulário. Ele só aparece na execução (no editor é um quadro com o endereço). A página roda isolada do programa: não enxerga o seu código, o seu computador nem os seus arquivos.' },
      { tipo: 'li', texto: 'Por padrão só abre endereços https de sites públicos. "Permitir http e rede local" libera http e endereços do próprio computador, e serve só para testar. Em "Domínios permitidos" você pode limitar a alguns sites (o domínio e seus subdomínios).' },
      { tipo: 'li', texto: 'Segurança: sem janelas novas, downloads, câmera, microfone, localização ou notificações; sem endereços file: ou ftp:; sem usuário e senha no endereço; os cookies e dados somem quando a execução termina. Não existe comando para executar código dentro da página.' },
      { tipo: 'li', texto: 'Métodos: open(endereço), go_back(), go_forward(), reload(), stop_loading(), get_url(), get_title(). Eventos: on_load (ev.url, ev.title), on_navigate (ev.url), on_error (ev.message) e on_blocked (ev.url, ev.reason) quando algo é recusado por segurança.' },
      { tipo: 'li', texto: 'Limites: no máximo 4 WebViews por tela, e a página aparece por cima dos outros componentes que estiverem no mesmo lugar. Esconder o componente fecha a página.' },
      { tipo: 'code', texto: '@form.web.on_blocked\ndef recusou(ev):\n    print("Recusado:", ev.url, ev.reason)\n\n@form.on_load\ndef inicio():\n    form.web.open("https://exemplo.com")' }
    ]
  },
  {
    id: 'exportar',
    titulo: 'Exportar o programa como .exe',
    blocos: [
      { tipo: 'p', texto: 'Em Arquivo > Exportar programa (.exe) a IDE salva o projeto e cria uma pasta com o nome dele. Dentro vai o programa (.exe), as telas, o código, os arquivos do projeto e um Python: quem recebe não precisa instalar nada.' },
      { tipo: 'li', texto: 'Para levar a outro computador Windows (64 bits), copie ou compacte a pasta INTEIRA; o .exe sozinho não funciona. A pasta tem algumas centenas de MB.' },
      { tipo: 'li', texto: 'O programa abre na primeira tela do projeto e fecha quando a janela é fechada. Erros do código ficam registrados em %APPDATA%/VForm Programas/<nome>/erros.log.' },
      { tipo: 'li', texto: 'Só vai o Python padrão: bibliotecas instaladas com pip não são incluídas. Arquivos que começam com ponto, __pycache__, .bak e telas removidas ficam de fora.' },
      { tipo: 'li', texto: 'Atenção: o código Python e os arquivos vão legíveis dentro da pasta. Não coloque senhas nem chaves no projeto. O .exe não é assinado, então o Windows pode avisar "editor desconhecido" ao abrir.' }
    ]
  },
  {
    id: 'validacao',
    titulo: 'Validação de campos',
    blocos: [
      { tipo: 'p', texto: 'Campos de texto, senha, data, caixa de seleção, grupo de opções e caixa de marcar podem conferir o que o usuário digitou. A mensagem de erro aparece junto do campo, em vermelho.' },
      { tipo: 'li', texto: 'No painel Propriedades: Obrigatório, Mínimo/Máximo de caracteres, Regra pronta (e-mail, endereço web, inteiro, número ou só dígitos), Padrão (expressão regular), Mensagem de erro e quando validar (ao mudar e/ou ao sair do campo).' },
      { tipo: 'li', texto: 'Campo vazio e opcional nunca dá erro. As regras são só estas, nenhum código é executado a partir do arquivo do formulário.' },
      { tipo: 'li', texto: 'No código: form.txtEmail.validate() confere e mostra o erro; is_valid() só diz se está certo; set_error("texto") e clear_error() mexem na mensagem; set_required(True) liga a obrigatoriedade.' },
      { tipo: 'li', texto: 'form.validate() confere todos os campos visíveis e habilitados, mostra os erros e leva o cursor ao primeiro com problema. form.is_valid() só responde; form.clear_errors() limpa as mensagens.' },
      { tipo: 'li', texto: 'O evento on_invalid avisa quando a validação de um campo falha (ev.message traz o texto).' },
      { tipo: 'code', texto: '@form.btnEnviar.on_click\ndef enviar():\    if form.validate():\n        app.show_message("Enviado!")' },
      { tipo: 'p', texto: 'Cuidado: um padrão (expressão regular) muito complicado pode demorar; os padrões têm no máximo 200 caracteres e só os 10 mil primeiros caracteres do texto são conferidos.' }
    ]
  },
  {
    id: 'campos-especiais',
    titulo: 'Máscaras, arquivos e grade',
    blocos: [
      { tipo: 'li', texto: 'MaskedField: na máscara, # é um dígito, A uma letra, * letra ou dígito, e o resto é fixo. Ex.: (##) #####-####. form.mf.set_value("11999998888") formata, e get_raw_value() devolve só os dígitos.' },
      { tipo: 'li', texto: 'FilePicker: o botão abre a janela de arquivos do sistema. O programa só recebe o caminho do que o usuário escolheu (ev.path, get_path(), get_paths()). Em "Extensões aceitas" escreva, por exemplo, png,jpg.' },
      { tipo: 'li', texto: 'MultiSelect: marque vários itens; "Máximo de escolhas" limita quantos. form.ms.selected_items traz a lista marcada.' },
      { tipo: 'li', texto: 'TimePicker e DateTimePicker usam sempre o horário local do computador, sem fuso: os valores são textos HH:MM e AAAA-MM-DDTHH:MM.' },
      { tipo: 'li', texto: 'Grid: componentes soltos dentro dele entram em colunas, na ordem; mude o número de colunas e os espaços no painel Propriedades. Em uma grade quem manda na posição é a grade (x e y não valem).' },
      { tipo: 'li', texto: 'Accordion: seções empilhadas. No editor, clique no cabeçalho de uma seção para editá-la (os componentes soltos dentro entram nessa seção). Ao executar, o usuário abre e fecha as seções; ative "Permitir várias abertas" para deixar mais de uma aberta. form.acd.expand(1), collapse(1), toggle(1), expand_all() e collapse_all() controlam pelo código (a primeira seção é a 0). Seções abertas empurram as de baixo: deixe espaço abaixo ou use um ScrollArea.' },
      { tipo: 'li', texto: 'ScrollArea: uma janela com barras de rolagem sobre um conteúdo maior (defina a largura e a altura do conteúdo). No editor, solte componentes em qualquer ponto do conteúdo, rolando a área. scroll_to(x, y), scroll_to_top() e scroll_to_bottom() rolam pelo código; scroll_x e scroll_y informam a posição, e on_scroll avisa quando o usuário rola.' },
      { tipo: 'li', texto: 'NavigationPanel: um menu lateral; on_navigate avisa o item escolhido, e dá para recolhê-lo com collapse().' },
      { tipo: 'code', texto: '@form.navMenu.on_navigate\ndef foi(ev):\n    form.pnlRelatorios.visible = (ev.value == "Relatórios")' }
    ]
  },
  {
    id: 'executar',
    titulo: 'Executar e pré-visualização ao vivo',
    blocos: [
      { tipo: 'li', texto: 'F5 (ou Executar) abre a janela do programa; Shift+F5 para.' },
      { tipo: 'li', texto: 'Com "Pré-visualização ao vivo" ligada (botão "Ao vivo"), a janela abre ao lado da IDE e se atualiza sozinha a cada mudança, como o Live Preview do VS Code. Ao fechar a prévia, a IDE volta ao tamanho de antes.' },
      { tipo: 'li', texto: 'Se o programa tiver várias telas, a prévia mostra a tela que estava aberta ao executar.' }
    ]
  },
  {
    id: 'seguranca',
    titulo: 'Segurança e validação do projeto',
    blocos: [
      { tipo: 'p', texto: 'O código Python do projeto roda com os mesmos privilégios do seu usuário. Isso NÃO é um ambiente isolado (sandbox).' },
      { tipo: 'li', texto: 'Projetos criados na IDE são confiáveis. Ao executar pela primeira vez um projeto aberto de fora, a IDE pede sua confirmação.' },
      { tipo: 'li', texto: 'Ao abrir, o project.json e os formulários são conferidos: nome de tela, caminhos (nada de ".." nem caminho absoluto), tipos de componente, propriedades e limites. Os problemas aparecem no Console com o arquivo, a tela, o componente e a propriedade.' },
      { tipo: 'li', texto: 'Formulário com erro de validação não executa até ser corrigido.' },
      { tipo: 'li', texto: 'Links simbólicos ou junções que apontem para fora da pasta do projeto são recusados na leitura e na gravação.' },
      { tipo: 'li', texto: 'Se o script travar ao carregar (laço infinito), a execução é interrompida depois de 30 s e o Python é encerrado.' }
    ]
  },
  {
    id: 'logs',
    titulo: 'Console e Logs',
    blocos: [
      { tipo: 'p', texto: 'O painel de baixo tem duas abas.' },
      { tipo: 'li', texto: 'Console: o que o programa escreve com print() e os erros da execução atual. "limpar" esvazia a lista.' },
      { tipo: 'li', texto: 'Logs: o histórico completo, com data, hora, nível (INFO, AVISO, ERRO) e o número da execução. Dá para filtrar por nível e o "limpar" do Console não o apaga.' }
    ]
  },
  {
    id: 'janela',
    titulo: 'A janela do formulário',
    blocos: [
      { tipo: 'li', texto: 'Arraste a barra de título para mover a janela dentro da área de trabalho; dois cliques nela centralizam de novo.' },
      { tipo: 'li', texto: 'Arraste as bordas direita, de baixo ou o canto para mudar o tamanho do formulário.' },
      { tipo: 'li', texto: 'Réguas (menu Exibir) mostram as medidas; linhas-guia aparecem ao alinhar com os vizinhos. Alt desliga o encaixe na grade.' },
      { tipo: 'li', texto: 'Menu Organizar: alinhar e distribuir componentes selecionados.' }
    ]
  }
]

export interface Atalho {
  teclas: string
  acao: string
}

export const ATALHOS: Atalho[] = [
  { teclas: 'F1', acao: 'Abre o dicionário (no componente selecionado, se houver)' },
  { teclas: 'F2', acao: 'Edita o texto do componente selecionado' },
  { teclas: 'F5', acao: 'Executa o formulário' },
  { teclas: 'Shift+F5', acao: 'Para a execução' },
  { teclas: 'Ctrl+N / Ctrl+O / Ctrl+S', acao: 'Novo projeto / Abrir projeto / Salvar' },
  { teclas: 'Ctrl+Z / Ctrl+Y', acao: 'Desfazer / Refazer' },
  { teclas: 'Ctrl+C / Ctrl+X / Ctrl+V', acao: 'Copiar / Recortar / Colar componentes' },
  { teclas: 'Ctrl+D', acao: 'Duplicar' },
  { teclas: 'Delete', acao: 'Excluir os selecionados' },
  { teclas: 'Setas', acao: 'Move o componente selecionado (Shift: passo maior)' },
  { teclas: 'Esc', acao: 'Limpa a seleção / fecha janelas e menus' },
  { teclas: 'Dois cliques no componente', acao: 'Cria e abre a função do evento dele no código' },
  { teclas: 'Botão direito', acao: 'Menu do componente (ou Colar, no fundo do formulário)' }
]

export interface Novidade {
  titulo: string
  itens: string[]
}

/** Histórico do que mudou, do mais novo para o mais antigo (aparece no manual). */
export const NOVIDADES: Novidade[] = [
  {
    titulo: 'Versão atual',
    itens: [
      'Mudança: reset() agora volta o componente a como foi desenhado no formulário (textos, itens, "Obrigatório"...), e não mais ao padrão do tipo de componente.',
      'Cinco apps de exemplo (saudação, calculadora, lista de tarefas, cadastro de contatos e controle de gastos), na pasta "exemplos" e no manual, com passo a passo.',
      'A IDE agora tem instalador para Windows (VForm-IDE-Setup), com atalhos e desinstalador; não precisa ter Python nem Node no computador.',
      'Exportar programa (.exe): o projeto vira uma pasta que roda em outro computador, com o Python junto. Veja o guia "Exportar o programa como .exe".',
      'Versão 1.0: DatePicker com formato à escolha (dd/MM/yyyy, MM/dd/yyyy, yyyy-MM-dd...) e calendário com o primeiro dia da semana (domingo ou segunda); e o evento on_resize do formulário, com form.width e form.height.',
      'WebView: páginas da internet dentro do formulário, isoladas do programa e só https de sites públicos (domínios podem ser limitados). Veja o guia "WebView".',
      'Eventos de teclado e mouse: on_key_down e on_key_up (ev.key, ev.ctrl, ev.shift, ev.alt) e on_submit (Enter) nos campos de texto; on_mouse_enter e on_mouse_leave em todos os componentes; ListView ganhou on_item_action (Enter no item); MaskedField ganhou o caractere dos espaços vazios; Chart ganhou export_image("grafico.png").',
      'PdfViewer (lê PDFs), RichTextEditor (texto formatado, sempre limpo de marcações perigosas) e CodeEditor (editor de código com realce de cores).',
      'Mídia: Image agora mostra a figura de verdade; ImageViewer, ImageGallery, AudioPlayer, VideoPlayer, FileList e FileDropZone, com acesso aos arquivos validado pelo programa.',
      'TreeView (árvore), Chart (barras, linha, área, pizza e rosca) e PropertyGrid (propriedades editáveis).',
      'Dados: DataGrid (ordenar, filtrar, paginar, editar, exportar CSV), ListView e LogViewer.',
      'Eventos input, focus e blur. Atenção: em campos de texto, senha e máscara, on_change agora só dispara quando o usuário termina de editar; para reagir a cada tecla use on_input.',
      'Accordion (seções que abrem e fecham) e ScrollArea (área com rolagem).',
      'Oito componentes novos: TimePicker, DateTimePicker, MaskedField (máscara), MultiSelect, ColorPicker, FilePicker (janela de arquivos do sistema), Grid (organiza em colunas) e NavigationPanel (menu lateral).',
      'Validação nativa: Obrigatório, tamanhos, regras prontas e padrão, com o erro junto do campo; validate(), is_valid(), set_error(), clear_error(), set_required(), form.validate() e o evento invalid.',
      'Componentes novos mais completos: prefixo/sufixo e sem negativos no NumericField, limite de caracteres na senha, botões Hoje e limpar na data, orientação vertical, textos do interruptor, aviso que pode ser fechado, Card e GroupBox que recolhem, e os eventos release, dismiss, collapse, expand e complete.',
      'Dez componentes novos: NumericField, PasswordField, DatePicker, Slider, ToggleSwitch, ProgressBar, Alert, Link, Card e GroupBox. A lista de componentes agora é agrupada por categoria.',
      'API comum de componentes: show/hide, enable/disable, focus/blur, set_tooltip, set_position, set_size e reset, declaradas no registro por tipo.',
      'Identidade estável: cada componente tem um uid interno; renomear o ID mantém seleção, histórico e a tela. Projetos antigos são atualizados (com cópia .bak).',
      'Component Registry: os componentes (propriedades, eventos, ações e ajuda) vêm de um único arquivo, lido pela IDE e pelo Python.',
      'Segurança: caminhos e links validados, limites no protocolo com o Python, prazo de carregamento e aviso de confiança.',
      'Validação do projeto e dos formulários ao abrir e antes de executar; base para migrações de versão.',
      'Várias telas: criar, trocar, remover e navegar pelo código com app.open_form.',
      'F2 e botão direito para editar o texto de um componente.',
      'Aba Logs, dicionário (F1) e este manual.',
      'Prévia ao passar o cursor sobre os componentes da lista.',
      'Pré-visualização ao vivo encaixada ao lado da IDE.',
      'Janela do formulário que pode ser movida; abertura do código bem mais rápida.',
      'Renomear um ID atualiza o código.'
    ]
  },
  {
    titulo: 'Versões anteriores',
    itens: [
      'Editor de código com autocompletar e avisos.',
      'Executar formulários com Python.',
      'Propriedades editáveis, auto-layout, tema escuro, réguas, alinhar, copiar e colar.'
    ]
  }
]

/** Entrada do índice do dicionário. */
export type Topic = { kind: 'component'; type: string } | { kind: 'term'; index: number } | { kind: 'guide'; id: string }
