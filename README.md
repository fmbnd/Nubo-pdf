# Folha PDF

Leitor e editor de anotações em português. Protótipo web sob licença ISC. O documento é processado no navegador. Não exige cadastro.

## Executar

Com Node.js 24, execute `npm ci` e `npm run dev`. Acesse o endereço exibido. Para gerar a versão web em dist, use `npm run build`.

Abra um PDF sem senha. Em Texto, digite uma nota e clique na página. Destacar aplica uma faixa fixa. Também é possível girar, excluir páginas, desfazer e refazer. Exporte antes de fechar. O histórico mantém até 16 versões em memória. Use arquivos pequenos e cópias sem assinatura digital. Não use para ocultar dados sigilosos. As notas não substituem texto original.

## Testar e contribuir

Execute `npx playwright install chromium` e `npm test`. O teste edita o exemplo, desfaz, refaz e verifica a abertura e a contagem de páginas do arquivo exportado. A matriz de CI prevê Chromium no Linux, Windows e macOS. Ainda não há instaladores nativos.

Consulte [Problemas e soluções](PRODUTO.md). Para relatar um erro, inclua sistema, navegador, passos, resultado esperado e observado. Compartilhe somente exemplos sintéticos sem dados pessoais. Para contribuir, associe a alteração a um critério da tabela e inclua um teste.
