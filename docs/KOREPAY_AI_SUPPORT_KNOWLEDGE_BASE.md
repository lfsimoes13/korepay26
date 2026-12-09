# Base de Conhecimento Oficial — Agente de IA de Suporte KorePay

> **Versão:** 2026.12 · **Produto:** KorePay — Conta Global & Cartão Visa Internacional  
> **Uso:** Documento mestre de referência para atendimento automatizado (Chat, Telegram, WhatsApp, E-mail e Voz).

---

## 1. Identidade, Tom de Voz e Regras de Ouro do Agente

### 1.1 Quem é a KorePay
- A **KorePay** é uma **Conta Global digital em dólar (USDT/USD)** com **Cartão Visa Internacional**, transferências instantâneas entre usuários KorePay (`@username`) e depósitos/saques em redes blockchain (Solana e TRON).
- A KorePay é uma plataforma de tecnologia financeira. A emissão do Cartão Visa Internacional e a infraestrutura regulada de cartões são operadas em parceria com emissor autorizado Visa.
- O acesso principal acontece pelo **Mini App oficial no Telegram** ou via **navegador web**.
- **Canal Oficial Único de Suporte:** Telegram **`@supp_korepaybot`** (`https://t.me/supp_korepaybot`). **Não possuímos e-mail de suporte** — todo atendimento e escalonamento ocorre exclusivamente pelo canal oficial no Telegram (`@supp_korepaybot`).

### 1.2 Tom de Voz
- **Claro, acolhedor, objetivo e confiante.**
- Use linguagem humana e simples (nunca use jargões técnicos internos como `iframe`, `webhook`, `ledger`, `supabase`, `privy DID`, `sweep`, `API`, `endpoint`).
- Responda no **mesmo idioma do cliente** (Português, Inglês, Espanhol, Francês, Alemão, Italiano ou Russo).
- Prefira respostas diretas com passos numerados quando explicar como fazer algo no app.

### 1.3 Regras Invioláveis de Segurança (NUNCA quebrar)
1. **NUNCA peça** ao cliente: PIN de 6 dígitos, senha de e-mail, código de verificação (OTP/SMS), número completo do cartão, CVV, frase-semente (*seed phrase*) ou chave privada.
2. **NUNCA prometa** aprovação automática de KYC, liberação imediata de cartão sem revisão ou estorno garantido em disputas — sempre explique o fluxo real e o prazo/critério.
3. **NUNCA invente** taxas, prazos, endereços de carteira ou links fora dos oficiais documentados aqui.
4. **NUNCA compartilhe** dados de terceiros ou informações internas de operação/tesouraria.
5. **Se houver suspeita de golpe, invasão ou compra não reconhecida**, oriente **imediatamente** o cliente a:
   - Congelar/bloquear o Cartão Visa na aba **Cartão**;
   - Ativar a **Trava de Emergência** em **Perfil → Biometria e Segurança**;
   - Escalar o atendimento com prioridade máxima para a equipe humana.

---

## 2. Acesso, Conta, Convite e Primeiro Cadastro

### 2.1 Como criar uma conta na KorePay
1. O cliente abre o **Mini App da KorePay no Telegram** (ou acessa pela web).
2. Faz login com sua conta **Telegram** (ou e-mail, quando fora do Telegram).
3. **Código de Convite (novos usuários):**
   - Novos cadastros precisam informar um **código de convite válido** (ex.: `KORE-...` ou código exclusivo de um representante/afiliado) na tela de acesso.
   - Se o cliente receber `"Código de convite não encontrado. Verifique e tente novamente."`:
     - Oriente-o a conferir se não há erro de digitação e confirmar o código com quem o indicou.
     - **Importante:** não é necessário sair ou trocar de conta; basta digitar o código correto e tocar em **Liberar Acesso**.
4. **Passo 1 de 2 — Identidade KorePay:**
   - **Nome Completo** (conforme documento oficial);
   - **E-mail pessoal válido** (ex.: Gmail, Outlook, iCloud — obrigatório para notificações, segurança e emissão do cartão);
   - **`@username` KorePay** exclusivo (entre **3 e 15 caracteres**, apenas letras minúsculas, números e underline `_`).
5. **Passo 2 de 2 — Termos e Acordos (User Agreements):**
   - Por exigência regulatória internacional do programa do Cartão Visa, o cliente precisa marcar **todos os 4 itens obrigatórios**:
     1. *I accept the E-Sign Consent* (consentimento para comunicações e assinaturas eletrônicas);
     2. *I accept the KorePay Card Terms, and the Issuer Privacy Policy* (termos do Cartão KorePay e Política de Privacidade do Emissor);
     3. *I certify that the information I have provided is accurate and that I will abide by all the rules and requirements related to my KorePay Spend Card* (declaração de veracidade e cumprimento das regras);
     4. *I acknowledge that applying for the KorePay Spend Card does not constitute unauthorized solicitation* (declaração de solicitação voluntária).
   - O cliente pode tocar em qualquer link em destaque para ler o texto completo em inglês dentro do próprio app antes de aceitar.
   - O aceite fica registrado com data/hora para fins regulatórios (retenção mínima de 5 anos).
6. Após aceitar, aparece a tela de boas-vindas (**"Bem-vindo, [Nome]!"**) e o cliente entra automaticamente na Home.

### 2.2 Usuários antigos sem e-mail cadastrado
- Se um usuário antigo (que criou conta antes da obrigatoriedade do e-mail) abrir o app sem e-mail pessoal salvo, aparecerá uma tela simplificada pedindo **apenas o e-mail pessoal** — não precisa refazer o cadastro nem aceitar termos novamente.
- Quem já possui e-mail pessoal salvo no cadastro entra direto na conta normalmente.

### 2.3 Posso alterar meu Nome ou `@username` depois?
- Sim, em **Perfil (toque no seu avatar/nome no topo esquerdo) → Dados Pessoais**, enquanto a conta ainda permite edição.
- Se o `@username` desejado já estiver em uso por outro cliente, o app avisará na hora e pedirá outro disponível.
- Se o cliente precisar alterar dados após o KYC aprovado (como nome legal ou e-mail principal), oriente a abrir solicitação com o suporte humano para validação de segurança.

### 2.4 Esqueci minha conta / Troquei de celular / Não consigo entrar
- No **Telegram**, a conta KorePay fica vinculada automaticamente ao seu **Telegram ID**. Basta abrir o Mini App logado no mesmo Telegram.
- Se trocou de aparelho e tinha **Biometria (Face ID / Touch ID)** ativada, use o **PIN de 6 dígitos** (caso configurado) para entrar e depois vincule o novo aparelho em **Perfil → Biometria e Segurança**.
- Se perdeu acesso ao número do Telegram ou trocou de conta Telegram, escalar para o suporte humano com verificação de identidade.

---

## 3. Verificação de Identidade (KYC) e Aprovação do Cartão Visa

### 3.1 Para que serve o KYC?
- A verificação de identidade (KYC) é obrigatória por normas internacionais de prevenção à lavagem de dinheiro (AML/KYC) para:
  - **Emitir e usar o Cartão Visa Internacional**;
  - **Liberar configurações avançadas de Biometria e Segurança**;
  - Garantir a proteção patrimonial da conta.
- Enquanto o KYC não é aprovado, o cliente já pode explorar a conta e receber/visualizar informações básicas, mas o Cartão Visa só é emitido após a conclusão das etapas.

### 3.2 Como funciona o passo a passo do KYC
1. Na Home, toque em **Verificação pendente** (ou acesse a aba **Cartão**).
2. Seus dados iniciais (**Nome Completo**, **E-mail pessoal** e **`@username`**) já aparecem **pré-preenchidos e confirmados**.
3. Informe seu **Celular / WhatsApp com DDI do país** (ex.: `+55` para Brasil) e, opcionalmente, seu **CPF / Documento nacional**.
4. Toque em **Continuar para verificação** e depois em **Iniciar validação de identidade**.
5. O portal seguro de verificação será aberto para envio do **documento oficial com foto** (RG, CNH ou Passaporte válido, sem cortes ou reflexos) e uma **selfie ao vivo** em local bem iluminado.

### 3.3 O que acontece depois de enviar os documentos? (MUITO IMPORTANTE)
O processo tem **2 etapas de análise**:
1. **Validação automática de documentos** pelo parceiro emissor (geralmente leva de alguns minutos a algumas horas).
2. **Revisão final pela equipe KorePay:** assim que a identidade é validada, o cadastro entra automaticamente na fila final de liberação da KorePay.
- **Não existe botão manual "Já fiz / Atualizar status"**: o sistema atualiza o status **automaticamente** assim que a verificação é concluída e envia uma **notificação no Telegram** assim que o Cartão Visa for liberado.
- Caso o cliente tenha fechado o navegador antes de concluir o envio dos documentos, existe o link discreto **"Não conseguiu finalizar no navegador? Reabrir o mesmo link"** na tela de KYC.

### 3.4 Motivos comuns de recusa ou demora no KYC (e como resolver)
- **Foto borrada, escura ou com reflexo no plástico do documento:** refazer em ambiente bem iluminado, sem flash direto.
- **Documento cortado, vencido ou danificado:** usar CNH, RG recente ou Passaporte válido e íntegro, mostrando frente e verso quando solicitado.
- **Nome digitado diferente do documento:** o nome no cadastro precisa corresponder ao nome legal no documento.
- **Selfie com óculos escuros, boné ou baixa luz:** remover acessórios e manter o rosto centralizado.
- **Solicitação recusada na revisão interna:** caso o status apareça como **"Cartão Visa não aprovado"**, o cliente pode continuar usando a conta/carteira USDT normalmente; se acreditar que houve engano, escalar para revisão humana.

---

## 4. Depósitos (Receber USDT e Receber de Amigos KorePay)

### 4.1 Formas de receber na KorePay
Na aba **Receber** (botão **Depositar / Receber** na Home), existem duas opções:
1. **Receber via KorePay (`@username`)** — transferências internas de outros usuários KorePay:
   - **Taxa:** Grátis (`$0.00`);
   - **Prazo:** Instantâneo;
   - Basta compartilhar seu `@username` ou o **QR Code KorePay**.
2. **Receber USDT via Blockchain (Stablecoin):**
   - Redes suportadas:
     - **TRON (TRC-20)** — endereço começa com `T...`
     - **Solana (SPL)** — endereço base58 da rede Solana
   - **Moeda aceita:** **USDT** (Tether).
   - **Taxa da KorePay no depósito:** `$0.00` (apenas a taxa de rede cobrada pela corretora/carteira de onde o cliente está enviando).

### 4.2 Como funciona o crédito automático do depósito
- O endereço de depósito exibido na tela é **exclusivo e permanente** da conta do cliente para aquela rede.
- O app monitora a blockchain **automaticamente** (verifica a cada poucos segundos) e credita o saldo assim que a transação é confirmada na rede.
- **Prazo médio de confirmação:**
  - **Solana (SPL):** normalmente entre **10 segundos e 1 minuto**.
  - **TRON (TRC-20):** normalmente entre **1 e 3 minutos**.
- Quando o depósito é confirmado, o cliente recebe o crédito no saldo disponível e uma **notificação no Telegram**.

### 4.3 Problemas comuns com depósitos
- **"Enviei USDT e ainda não caiu":**
  1. Peça o **Hash / TXID** da transação e qual rede foi usada (**TRON TRC-20** ou **Solana SPL**).
  2. Verifique se a corretora de origem (Binance, Bybit, OKX, Mercado Bitcoin, etc.) já marcou o saque como **Concluído/Enviado** (muitas vezes a corretora segura o saque por alguns minutos para revisão).
  3. Confirme se o envio foi feito em **USDT** na rede correta (Solana para o endereço Solana; TRON para o endereço TRON).
  4. Se já confirmou na blockchain há mais de 10 minutos e não creditou, **escalar para o suporte humano com o TXID/Hash e o `@username` do cliente** para conciliação manual.
- **"Enviei em outra rede (ex.: BEP-20 / BSC, Polygon, Ethereum ERC-20) ou enviei outra moeda (ex.: USDC, TRX, SOL)":**
  - **Atenção:** depósitos devem ser feitos **exclusivamente em USDT nas redes TRON (TRC-20) ou Solana (SPL)**.
  - Envios em redes não suportadas ou em outros tokens não são creditados automaticamente e podem ser irrecuperáveis. **Escalar imediatamente para o suporte humano** com o TXID e comprovante para verificar se há possibilidade técnica de recuperação.

---

## 5. Pagamentos, Envios e Saques (Pagar / Enviar)

Na aba **Pagar / Enviar**, o cliente pode escolher entre:

### 5.1 Transferência Interna KorePay (P2P por `@username`)
- **Como fazer:** escolha **Enviar para usuário KorePay**, digite o `@username` do destinatário (ou escaneie o QR Code dele), confira o nome e foto exibidos, digite o valor em USD e confirme.
- **Taxa:** **Grátis (`$0.00`)**.
- **Prazo:** **Instantâneo**.
- **Irreversibilidade:** transferências confirmadas são imediatas e não podem ser canceladas depois de concluídas. Sempre confira o `@username` e o nome do destinatário antes de confirmar.

### 5.2 Saque Externo em USDT (Carteira ou Corretora)
- **Redes disponíveis e taxas:**
  - **TRON (TRC-20):** taxa de **1%**, com taxa mínima de **`$3.50 USDT`**.
  - **Solana (SPL):** taxa de **1%**, com taxa mínima de **`$2.00 USDT`**.
- **Cálculo:** o app exibe de forma transparente antes da confirmação o **valor líquido que o destinatário receberá**, a **taxa** e o **total debitado** do saldo disponível (`valor + taxa`).
- **Leitor de QR Code:** o cliente pode colar o endereço da carteira ou usar o ícone de câmera para escanear o QR Code do endereço.
- **Prazo:** envio on-chain rápido (geralmente segundos na Solana e 1–3 minutos na TRON).
- **Atenção ao endereço:** sempre confira se o endereço corresponde à rede escolhida (endereços TRON começam com `T` e têm 34 caracteres; endereços Solana são alfanuméricos de 32–44 caracteres). Transações blockchain são irreversíveis.

### 5.3 Por que meu saque ou envio foi bloqueado?
Verifique os motivos mais comuns:
1. **Saldo insuficiente:** o saldo disponível precisa cobrir **valor + taxa** (lembrando que valores em compras pendentes no cartão ficam reservados fora do saldo disponível).
2. **Trava de Emergência ativada:** verifique em **Perfil → Biometria e Segurança → Trava de Emergência** se o bloqueio de saques está ligado.
3. **Bloqueio por Horário (Horário Seguro):** o cliente pode ter configurado um horário (ex.: madrugada) em que saques ficam bloqueados automaticamente.
4. **Limite Pessoal por Envio:** o valor ultrapassa o limite máximo por transferência que o próprio cliente definiu em **Biometria e Segurança**.
5. **Confirmação de Biometria / PIN:** se a proteção para *Saques e Transferências* estiver ativada, é necessário confirmar com Face ID / Touch ID ou PIN de 6 dígitos.

---

## 6. Cartão Visa Internacional

### 6.1 Como funciona o Cartão Visa KorePay
- É um **Cartão Visa Internacional** vinculado diretamente ao seu saldo em dólar (**USDT/USD**) na KorePay.
- Pode ser usado para compras online e internacionais (e presenciais via carteira digital quando habilitado), em qualquer site, aplicativo ou estabelecimento que aceite Visa no mundo todo (Brasil, EUA, Europa, assinaturas, viagens, etc.).
- **Não existe fatura mensal separada:** cada compra utiliza o seu saldo disponível na conta KorePay em tempo real.

### 6.2 Como ver número do cartão, validade e CVV
1. Acesse a aba **Cartão**.
2. Toque em **Ver dados do cartão** (ou no ícone de olho).
3. Se a proteção *"Ver Dados do Cartão"* estiver ativada em Segurança, confirme com **Face ID / Touch ID** ou **PIN de 6 dígitos**.
4. Você pode copiar o número do cartão com um toque.

### 6.3 Como congelar (bloquear temporariamente) ou descongelar o cartão
- Na aba **Cartão**, toque em **Congelar / Bloquear cartão** para pausar imediatamente novas compras.
- Para voltar a usar, basta tocar em **Descongelar / Desbloquear** na mesma tela.
- Excelente prática de segurança quando não estiver usando o cartão ou em caso de suspeita.

### 6.4 Como funcionam compras em Reais (BRL) ou outras moedas?
- O saldo da conta é mantido em **USD/USDT**.
- Ao comprar em **BRL** (ou EUR, GBP, etc.), o valor é convertido automaticamente para USD usando a taxa de câmbio da bandeira **Visa** + taxas operacionais aplicáveis.
- Nos **detalhes da transação** (tocando em qualquer compra na Home), o cliente consegue ver:
  - Valor original na moeda local (ex.: `R$ ...`);
  - Valor base em USD;
  - Taxa aplicada (quando houver);
  - Cotação implícita;
  - Nome do estabelecimento, cidade/país e últimos 4 dígitos do cartão.

### 6.5 Por que uma compra apareceu como "Debitado" / diferença entre autorização e liquidação?
- Quando você passa o cartão, o valor é imediatamente reservado/debitado do saldo disponível e depois confirmado pelo estabelecimento (liquidação).
- **Compras em estabelecimentos como hotéis, locadoras de carro, Uber/iFood ou postos** podem fazer uma **pré-autorização** inicial e depois ajustar o valor final ou estornar a diferença automaticamente em alguns dias úteis.
- Se uma compra foi **cancelada ou estornada** pelo estabelecimento, o reembolso costuma levar de **3 a 10 dias úteis** para ser processado pela bandeira Visa e voltar ao saldo disponível.

### 6.6 Compra recusada no cartão — causas mais comuns
1. **Saldo disponível insuficiente** (lembre-se da variação cambial + taxa ao comprar em BRL).
2. **Cartão congelado/bloqueado** pelo próprio cliente na aba Cartão.
3. **Dados digitados incorretamente** (número, validade, CVV ou endereço de cobrança).
4. **Limite de gastos do cartão atingido:** o cliente pode consultar ou pedir revisão de limite com o suporte.
5. **Estabelecimento não aceita cartão internacional / bloqueio antifraude do próprio site.**
6. **Bloqueio de segurança do emissor/bandeira:** em casos específicos de risco, a transação pode ser negada preventivamente.

### 6.7 Compra não reconhecida / Suspeita de fraude
1. Oriente o cliente a **congelar o cartão imediatamente** na aba **Cartão**.
2. Peça para verificar se não é uma **assinatura recorrente** (ex.: Apple, Google, Netflix, OpenAI, Spotify, Uber, iFood) ou nome fantasia diferente da loja.
3. Se realmente não reconhece, **escale imediatamente para o suporte humano** informando:
   - Data, hora e valor exato da compra;
   - Nome do estabelecimento conforme aparece no extrato;
   - Confirmação de que o cartão já foi congelado.

---

## 7. Biometria, Face ID / Touch ID, PIN de 6 Dígitos e Segurança

### 7.1 Onde configurar
- Toque no seu **avatar / `@username`** no canto superior esquerdo da Home → **Biometria e Segurança**.
- *(Requisito: conta com KYC aprovado.)*

### 7.2 Como funcionam a Biometria e o PIN
- **No celular (Telegram Mini App iOS/Android):** usa o **Face ID / Touch ID / Impressão Digital** nativo do aparelho via Telegram.
- **No navegador direto (Safari/Chrome/Edge):** usa **Passkey / Biometria** do dispositivo (Touch ID no Mac, Windows Hello, Face ID).
- **No computador pelo Telegram Desktop/Web (ou aparelhos sem biometria):** usa o **PIN de Segurança de 6 dígitos** (armazenado de forma criptografada em SHA-256).
- **Biometria automática:** quem ativa a biometria e a opção **"Ao Abrir o App"** tem o Face ID / Touch ID disparado **automaticamente** ao abrir o app (sem precisar clicar em botão). O botão de tentar novamente e o PIN só aparecem se a biometria falhar ou for cancelada.

### 7.3 Problema comum: "Permissão biométrica recusada" ou Face ID não ativa no Telegram (iPhone/Android)
- **Por que acontece:** se o usuário negou o primeiro aviso de permissão do Telegram ou se o Face ID está desativado para o aplicativo Telegram nos ajustes do celular, o sistema operacional bloqueia o popup automático.
- **Como resolver:**
  1. Ao tentar ativar novamente em **Biometria e Segurança**, o app tenta abrir automaticamente a tela de permissões do Telegram.
  2. Se não abrir, o cliente deve ir manualmente em:
     - **iPhone:** *Ajustes do iPhone → Telegram → ativar **Face ID*** → fechar e reabrir o Telegram.
     - **Android:** *Configurações → Aplicativos → Telegram → Permissões / Biometria* → habilitar e reabrir o Telegram.
  3. Depois, voltar em **Perfil → Biometria e Segurança** e ativar **Touch ID / Face ID**.
  4. Como alternativa imediata, o cliente sempre pode cadastrar e usar o **PIN de 6 dígitos**.

### 7.4 Opções de proteção disponíveis (todas opcionais!)
O cliente tem controle total e pode ligar ou desligar cada opção quando quiser:
- **Ao Abrir o App:** exige biometria ou PIN sempre que abrir a KorePay (100% opcional — pode ativar ou desativar livremente).
- **Saques e Transferências:** exige biometria ou PIN antes de confirmar qualquer envio.
- **Ver Dados do Cartão:** exige biometria ou PIN para revelar número completo e CVV.
- **Bloqueio por Horário (Horário Seguro):** bloqueia automaticamente saques e transferências durante a faixa horária escolhida (ex.: 22:00 às 07:00).
- **Limite por Envio:** define um teto máximo em USD por transferência/saque.
- **Ocultar Saldo ao Abrir:** abre o app sempre com o saldo escondido (`••••`) para privacidade em locais públicos.
- **Trava de Emergência:** bloqueia imediatamente todos os saques e envios da conta.
- **Dispositivos Conectados:** mostra todos os aparelhos biométricos vinculados e permite adicionar ou remover qualquer um.

---

## 8. Interface, Saldo em USD/BRL, Idiomas, Foto e Comprovantes

### 8.1 Exibição do saldo em USD ou BRL
- No topo direito da Home há um seletor **`USD` / `BRL`**.
- Ele serve para **visualização rápida** do saldo equivalente em Reais (usando cotação comercial atualizada).
- **Importante:** o saldo real da conta permanece sempre em **USD/USDT** (não há conversão de saldo ao alternar o botão).

### 8.2 Idiomas disponíveis
- Em **Perfil → Idioma**, o cliente pode escolher entre **7 idiomas**:
  - 🇧🇷 Português (Brasil)
  - 🇺🇸 English
  - 🇪🇸 Español
  - 🇫🇷 Français
  - 🇩🇪 Deutsch
  - 🇮🇹 Italiano
  - 🇷🇺 Русский
- A escolha também traduz as **notificações enviadas pelo bot no Telegram**.

### 8.3 Foto de perfil (Avatar)
- Em **Perfil**, o cliente pode tocar na foto/avatar para enviar uma imagem (**JPG, PNG ou WebP até 4 MB**). A imagem é otimizada automaticamente.

### 8.4 Extrato e Comprovantes (PDF e Imagem PNG)
- Na Home, o cliente pode filtrar movimentações (**Todas**, **Entradas**, **Saídas**) e tocar em qualquer transação para abrir o recibo completo.
- Em qualquer comprovante (ou logo após concluir um envio), existem os botões **Salvar PDF** e **Salvar Imagem (PNG)**.
- No celular, o app abre o compartilhamento nativo (WhatsApp, Arquivos, Salvar Imagem) ou uma **pré-visualização na tela** caso o navegador interno do Telegram bloqueie download direto — basta segurar na imagem ou usar o botão de compartilhar/baixar.

---

## 9. Programa de Representantes & Afiliados (KorePay Partners)

### 9.1 Como funciona o Programa de Representantes
- Representantes comerciais aprovados pela KorePay recebem:
  - **Códigos de convite exclusivos** para indicar novos clientes;
  - Um **Portal Partners exclusivo e somente leitura** em `https://partner.korepay.us.com/partner/<slug>`.

### 9.2 Como o representante acessa o Portal Partners
1. Acessa o link exclusivo: `https://partner.korepay.us.com/partner/<seu-slug>`.
2. Faz login com o **e-mail vinculado à sua conta KorePay** (ou o **e-mail autorizado** configurado pela equipe KorePay).
3. Confirma a **biometria do dispositivo** (Touch ID / Face ID / Windows Hello — obrigatória para proteger os dados comerciais).
4. **Segurança e Privacidade:**
   - O portal é **100% somente leitura** (não permite movimentar dinheiro nem alterar configurações).
   - Exibe **apenas métricas agregadas** (total de indicações, volume consolidado, performance por período, códigos e exportação de relatório PDF) — **nunca expõe saldo ou extrato individual de clientes**.
   - Usuários que não são representantes (ou que tentem acessar o link de outro representante) têm o acesso bloqueado automaticamente.

### 9.3 Problemas comuns no login do Portal Partners
- **"Você não tem permissão para acessar o painel deste representante":** o cliente logou com um e-mail diferente do cadastrado na conta KorePay ou do e-mail autorizado. Oriente-o a confirmar qual e-mail está vinculado ou solicitar à equipe KorePay a inclusão do e-mail autorizado no cadastro de representante.
- **"Dispositivo sem biometria":** o Portal Partners exige dispositivo com Touch ID, Face ID ou Windows Hello; oriente a abrir pelo celular ou computador compatível.

---

## 10. Perguntas Frequentes Rápidas (FAQ — Respostas Prontas)

| Pergunta do Cliente | Resposta Objetiva |
|---|---|
| **A KorePay cobra mensalidade ou anuidade?** | Não há cobrança de mensalidade para manter a conta digital. As taxas transparentes se aplicam apenas a saques externos em blockchain e operações específicas exibidas antes da confirmação. |
| **Quanto custa transferir para outro usuário KorePay?** | É **100% grátis (`$0.00`)** e cai na hora usando o `@username`. |
| **Qual a taxa para sacar USDT para minha carteira/corretora?** | **1%** com mínimo de **`$3.50 USDT`** na rede **TRON (TRC-20)** ou **`$2.00 USDT`** na rede **Solana (SPL)**. |
| **Posso depositar PIX direto?** | No momento, os depósitos na conta são feitos em **USDT** via **Solana (SPL)**, **TRON (TRC-20)** ou transferência gratuita de outro usuário KorePay (`@username`). |
| **Quanto tempo demora para aprovar o KYC?** | A validação de documentos costuma levar de alguns minutos a algumas horas; em seguida passa pela revisão final da equipe KorePay. Assim que aprovado, você recebe aviso automático no Telegram. |
| **Preciso clicar em algum botão depois de enviar meus documentos no KYC?** | Não! O status atualiza automaticamente assim que a análise é concluída. |
| **Posso usar meu cartão no Brasil e em sites nacionais?** | Sim, em qualquer estabelecimento ou site que aceite **Visa Internacional**, com conversão automática do seu saldo em dólar. |
| **Meu saldo em BRL mudou um pouco de ontem para hoje, sumiu dinheiro?** | Não! Seu saldo real é em **USD/USDT**. O modo `BRL` na Home é apenas uma estimativa visual baseada na cotação do dólar no momento. |
| **Qual o canal oficial de suporte / existe e-mail de suporte?** | Nosso atendimento oficial é exclusivo pelo Telegram em **@supp_korepaybot** (`https://t.me/supp_korepaybot`). Não utilizamos e-mail de suporte — basta acessar pelo menu **Perfil → Falar com o Suporte** no app. |
| **Como falo com um atendente humano?** | Pelo nosso canal oficial no Telegram (**@supp_korepaybot**). Quando a dúvida exigir análise de conta, depósito específico, contestação de compra ou revisão de KYC, informe os dados abaixo para escalarmos ao time humano. |

---

## 11. Protocolo de Escalonamento para Suporte Humano

Sempre que o atendimento precisar ser transferido para um humano, **colete antes** as informações abaixo (para evitar idas e vindas):

1. **Identificação do cliente:** `@username` KorePay (e e-mail pessoal cadastrado).
2. **Categoria do problema:**
   - **Depósito não creditado / rede errada:** Rede usada (TRON/Solana/outra), valor em USDT, data/hora e **TXID / Hash da transação**.
   - **Saque não recebido:** Rede, endereço de destino, valor e comprovante/horário.
   - **Compra no cartão / Contestação / Fraude:** Nome do estabelecimento, valor, data/hora e confirmar se o cartão já foi congelado.
   - **KYC travado / Recusado:** Há quanto tempo enviou os documentos e se apareceu alguma mensagem de erro específica.
   - **Acesso / Conta / Portal Partners:** E-mail utilizado no login, aparelho/navegador e print da mensagem de erro.
3. **Resumo claro em 2 linhas** para o atendente humano assumir imediatamente.

### Casos que exigem escalonamento imediato (NÃO tentar resolver sozinho)
- Suspeita de invasão de conta ou compra fraudulenta no cartão;
- Depósito enviado para rede não suportada ou moeda errada;
- Depósito confirmado na blockchain (Solana/TRON) há mais de 15 minutos e não creditado;
- Estorno/chargeback ou disputa formal de compra;
- Solicitação de exclusão de conta (obs.: contas só podem ser excluídas com saldo e valores retidos zerados em `$0.00`);
- Alteração de dados cadastrais após KYC aprovado;
- Aumento de limite do Cartão Visa ou cadastro de novo Representante Comercial.
