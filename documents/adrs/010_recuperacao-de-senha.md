---
Identificador: 010
Situação: Aceito
Título: Recuperação de Senha pelo Administrador
Criação: 01-12-2026
Atualização:
---

# Contexto

O REQ 03 prevê que o usuário consiga recuperar a senha da própria conta. O VetCare é operado por uma equipe interna de clínica, com poucos usuários e sem infraestrutura própria de envio de e-mail nesta etapa.

A autenticação usa e-mail e senha, com apenas o hash scrypt persistido (ADR 004), e as ações são autorizadas por permissões (ADR 003) e registradas em auditoria (ADR 005). Uma implementação anterior baseada em link de uso único enviado por e-mail, com integração ao Resend, chegou a ser integrada, mas dependia de um provedor externo, de entregabilidade de e-mail e ampliava a superfície de ataque com tokens e endpoints públicos. Essa implementação foi removida.

# Decisão

A recuperação de senha passa a ser uma ação administrativa, executada na tela de usuários:

- Apenas usuários com a permissão `users.write` — hoje somente o papel **Administrador** — podem redefinir a senha de outro usuário. A própria conta é bloqueada nesse fluxo; a senha do administrador continua sendo alterada pelo formulário de edição do usuário.
- O endpoint é `POST /api/users/:id/reset-password`, protegido por sessão, mesma origem e `users.write`.
- O servidor gera uma senha temporária de 12 caracteres com `crypto.randomInt`, usando um alfabeto alfanumérico sem caracteres ambíguos. A senha é devolvida **uma única vez** na resposta; não há endpoint de consulta nem armazenamento em texto puro.
- Apenas o hash scrypt da nova senha é persistido. A senha não é gravada em logs, auditoria ou mensagens de erro.
- Todas as sessões do usuário alvo são revogadas na mesma transação que altera a senha. Usuários inativos também podem ser resetados; eles só voltam a autenticar após a reativação.
- A ação gera o registro de auditoria `users.password_reset`, com o administrador responsável, o usuário alvo, IP e user-agent.
- A interface da lista de usuários exibe o botão **Resetar senha** para todos os usuários, exceto a própria conta do administrador. Após confirmação, um diálogo nativo exibe a senha com opção de cópia e o aviso de que ela não será mostrada novamente; ao fechar, a senha é descartada do estado da aplicação.
- O fluxo por e-mail foi removido: a tela de login não oferece “Esqueci minha senha”, os endpoints públicos não existem e a migration 009 remove a tabela `password_reset_tokens`. A migration 008 permanece apenas como registro histórico de uma migração já aplicada.

O REQ 03 fica **parcialmente** atendido nesta etapa: não há solicitação feita pelo próprio usuário, e a entrega da senha temporária é feita pelo administrador por um canal externo (presencialmente, telefone ou outro meio acordado pela clínica).

# Consequências

## Positivas

- Nenhuma dependência de provedor de e-mail, domínio verificado ou entregabilidade.
- Atendimento imediato pelo administrador, sem espera por link ou token.
- Menor superfície de ataque: não há tokens públicos, endpoints anônimos nem links com prazo.
- A senha em texto puro existe apenas na resposta e no diálogo até o fechamento; o banco guarda somente o hash scrypt.
- Sessões antigas do alvo são invalidadas, reduzindo o risco de acesso com a senha anterior.
- A ação fica rastreável na auditoria e protegida pelo RBAC existente.

## Negativas

- Depende da disponibilidade do administrador; o usuário não consegue se recuperar sozinho.
- A senha precisa ser entregue fora de banda e pode ser compartilhada de forma insegura.
- Não há troca obrigatória de senha no primeiro acesso nem autoatendimento para alterá-la; a senha gerada permanece válida até um novo reset administrativo.
- Se a resposta HTTP se perder depois que o servidor concluir o reset, a senha temporária não poderá ser recuperada e um novo reset será necessário.
- A senha em claro transita brevemente pela memória do servidor, pela resposta e pelo estado do frontend.
- O REQ 03 permanece parcial enquanto não existir solicitação pelo próprio usuário.

# Alternativas Consideradas

- **Link de recuperação por e-mail com token:** foi implementado e depois removido. Daria autoatendimento, mas exigia provedor externo, configuração de remetente, tratamento de entregabilidade e mais superfície de ataque nesta etapa.
- **Administrador definir manualmente a nova senha:** simples, porém favorece senhas fracas ou reutilizadas e faz o administrador conhecer a senha definitiva do usuário.
- **Perguntas de segurança:** enfraquecem a autenticação e dependem de dados pessoais que podem ser descobertos.
- **Manter os dois fluxos (e-mail e reset administrativo):** duplicaria caminhos de recuperação, mensagens e manutenção, além de confundir qual é o fluxo oficial.
