# Problemas e soluções para o Folha PDF

Público inicial proposto — pessoas que revisam contratos, materiais de estudo e formulários em mais de um sistema. O primeiro objetivo é abrir, localizar, anotar e devolver uma cópia fiel sem cadastro.

As fontes documentam recursos e restrições. Não medem a frequência das reclamações. As hipóteses abaixo precisam de testes com usuários. P0 indica risco de perda ou barreira à revisão, P1 indica ganho de produtividade e P2 indica trabalho especializado.

| Prioridade | Problema e origem | Solução proposta | Como verificar |
|---|---|---|---|
| P0 | O [Acrobat](https://www.adobe.com/acrobat/pricing.html) distribui recursos entre planos. Quem só edita ocasionalmente pode hesitar em assinar. | Manter leitura, anotação, organização e exportação livres de cobrança e login. | Completar o fluxo em perfil novo sem conta e sem marca-d’água. |
| P0 | Os [requisitos do Acrobat desktop](https://helpx.adobe.com/acrobat/system-requirements.html) e o [SumatraPDF](https://www.sumatrapdfreader.org/free-pdf-reader) deixam lacunas para quem alterna entre Windows, macOS e Linux. | Manter um núcleo web e testar a mesma suíte nos três sistemas. Depois avaliar instalação como PWA. | Abrir e exportar o mesmo exemplo em cada sistema. Comparar páginas, texto e posição das notas. |
| P0 | O [Preview da Apple](https://support.apple.com/guide/preview/annotate-a-pdf-prvw11580/mac) distingue anotar de editar conteúdo. Nosso botão Texto também pode gerar confusão. | Renomear para Inserir nota e separar edição de conteúdo. | Em cinco testes de uso, verificar se cada pessoa prevê que o texto de origem permanece. |
| P0 | [Assinaturas digitais](https://helpx.adobe.com/acrobat/kb/edit-signed-PDF.html) podem restringir mudanças. Regravar o arquivo pode invalidá-las. | Detectar assinaturas antes de editar, abrir em leitura e orientar a obter o original sem assinatura. | Testar arquivos assinados e sem assinatura. Bloquear gravação do primeiro sem afirmar validade criptográfica. |
| P0 | No protótipo, fechar a aba perde o trabalho. | Indicar alterações pendentes, avisar ao sair e oferecer recuperação local opcional com descarte explícito. | Simular fechamento após duas notas e conferir a restauração e a exclusão do rascunho. |
| P0 | No protótipo, a página é uma imagem sem busca nem seleção. | Adicionar camada de texto do PDF.js, busca com acentos, foco de teclado e destaque por seleção. | Localizar “árvores”, copiar a frase e destacar duas linhas com zoom de 150%. Conferir em outro leitor. |
| P0 | Hipótese de privacidade — equipes podem proibir o envio de documentos a serviços externos. | Manter processamento local e oferecer modo offline após instalação. | Bloquear rede e verificar abertura, edição e exportação sem transmissão do documento. |
| P1 | A [FAQ do PDF.js](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions) explica o custo de renderizar muitas páginas. O histórico atual também duplica arquivos. | Renderizar páginas visíveis, limitar cache e guardar operações em vez de cópias completas. | Medir memória e tempo até a primeira página em PDFs de 10, 100 e 500 páginas antes e depois de 15 edições. |
| P1 | Digitalizações sem camada de texto impedem busca. | Oferecer OCR local em português com revisão lado a lado. | Comparar a transcrição com amostras conhecidas, incluindo acentos, datas e valores. |
| P1 | Hipótese de interoperabilidade — notas podem mudar de posição em páginas giradas. | Usar coordenadas PDF e oferecer exportação de anotações padrão ou incorporadas à página. | Comparar em Acrobat Reader, Preview e Firefox com rotações de 0°, 90°, 180° e 270°. |
| P2 | Trocar texto original pode mudar fontes e quebrar linhas. | Detectar fontes disponíveis, mostrar prévia e avisar quando a substituição não couber. | Testar PDF com duas colunas e conferir que o restante da página ficou intacto. |
| P2 | Cobrir um CPF com um retângulo pode deixar o dado recuperável. | Criar ferramenta separada de remoção permanente e revisar conteúdo oculto. | Usar identificadores fictícios e validar texto, imagens, metadados e revisões com ferramenta independente antes de liberar. |

## Validação inicial

Convidar cinco pessoas para a mesma tarefa em seu leitor habitual e no Folha PDF, alternando a ordem. Usar um contrato fictício de dez páginas. Pedir que encontrem uma cláusula, destaquem duas linhas, insiram uma nota e exportem uma cópia. Medir tempo, erros, pedidos de ajuda e fidelidade ao reabrir. Registrar sistema e versão. Publicar resultados agregados e revisar prioridades. Essa amostra orienta decisões iniciais e não representa todo o mercado.
