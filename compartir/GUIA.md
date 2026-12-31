# Pôr o Compartir a funcionar

Ordem: endereço → servidor → configuração → apps → Google Play. Os ficheiros `.bat` abrem com duplo clique.

## 1. Endereço gratuito (DuckDNS)
1. Entra em https://www.duckdns.org e cria um subdomínio, por exemplo `anossafamilia`.
2. Guarda o **token** que aparece no topo da página. É como uma palavra-passe.

## 2. Servidor gratuito (Oracle Cloud)
1. Cria conta em https://www.oracle.com/cloud/free/. Pede um cartão para confirmar a identidade. A *home region* não pode ser mudada depois.
2. **Compute > Instances > Create instance**:
   - Imagem: **Canonical Ubuntu 24.04**
   - Shape: **Ampere, VM.Standard.A1.Flex**, com **1 OCPU e 4 GB**. Confirma que diz *Always Free-eligible*.
   - Rede: cria uma nova, com IP público.
   - SSH: **Generate a key pair** e descarrega a **chave privada**. Guarda-a em `C:\Users\<o teu nome>\.ssh`; noutra pasta, o Windows pode recusá-la.
   - Se aparecer *Out of capacity*, usa a shape **VM.Standard.E2.1.Micro** (1 GB, também *Always Free*); o instalador cria a memória de reserva. Ou tenta a Ampere mais tarde.
3. Na rede da máquina (**Subnet > Security List > Add Ingress Rules**): origem `0.0.0.0/0`, protocolo TCP, porta de destino **443**. **Não abras a porta 8090.**
4. Copia o **Public IP address**.

A Oracle pode recuperar máquinas gratuitas paradas: durante 7 dias, processador, rede e memória todos abaixo de 20 %. Por isso convém uma máquina pequena, e cópias de segurança fora dela (passo 7).

## 3. Instalar o servidor
`oracle\ENVIAR_PARA_ORACLE.bat`. Da primeira vez pede o IP e o caminho da chave. Serve também para atualizar.

## 4. Configurar
1. Abre `oracle\CONFIGURAR_SERVIDOR.bat`, deixa a janela aberta e vai a http://localhost:8095.
2. **Entrar como administrador principal** (palavra-passe inicial `Admin`) e **muda logo a palavra-passe**.
3. No assistente: em "endereço IP do NAS" põe o **IP público** da Oracle; depois o subdomínio e o token do DuckDNS; porta HTTPS **443**. Salta o que for da rede de casa.
4. Passado cerca de um minuto, `https://anossafamilia.duckdns.org` deve abrir.
5. Cria a família e os dois perfis.

## 5. Apps
1. Em `android`, copia `compartir.exemplo.properties` para `compartir.properties` e escreve o endereço em `host=`, sem `https://`. Este ficheiro fica só no teu PC.
2. **Android:** `android\GERAR_APP.bat`. Resultado em `D:\16. Compartir\app-android`.
   A chave fica em `D:\16. Compartir\chaves`. **Guarda uma cópia dela e da palavra-passe**; nunca as ponhas no GitHub.
3. **Windows:** `windows\GERAR_EXE.bat`. Resultado em `D:\16. Compartir\app-windows`. Copia a pasta inteira para o outro PC. O Windows pode avisar que o programa é de um editor desconhecido, porque não tem certificado pago.
4. Volta a correr `oracle\ENVIAR_PARA_ORACLE.bat`, para o servidor reconhecer a app Android. Sem isto, a app mostra uma barra de endereço.

## 6. Teste interno na Google Play
1. https://play.google.com/console (a conta de programador tem uma taxa única) > **Criar app**.
2. **Testes > Teste interno > Criar versão**: envia o `.aab`. O ícone para a loja é `android\icone-play-512.png`.
3. Em **Testadores**, junta os dois emails Google e envia o link de convite.
4. Em **Assinatura de apps**, copia a impressão **SHA-256** da *chave de assinatura da app* para `playSha256=` em `compartir.properties`. Corre `GERAR_APP.bat` e `ENVIAR_PARA_ORACLE.bat` outra vez. Sem isto, a versão instalada pela Play mostra a barra de endereço.

O nome técnico `com.compartir.familia` não pode mudar depois do primeiro envio.

## 7. Cópias de segurança
O servidor faz uma por dia. `oracle\TRAZER_COPIA.bat` guarda a mais recente neste PC, em `D:\16. Compartir\copias`. Faz isto todas as semanas.

## 8. Manter acordado o servidor gratuito do Render
O Render adormece ao fim de 15 minutos sem visitas. Uma visita de 10 em 10 minutos evita-o. Não precisa de chaves nem de palavras-passe.
1. Crie uma conta gratuita em [cron-job.org](https://cron-job.org) e carregue em **Create cronjob**.
2. **Title**: `Compartir`. **URL**: `https://O-SEU-SERVIDOR/api/health` (o endereço que usa na app, com `/api/health` no fim).
3. **Execution schedule**: *Every 10 minutes*.
4. Em **Notify me when**, ligue o aviso para quando a visita falha e para quando a tarefa é desligada.
5. Carregue em **Test run**: tem de dar `200 OK`. Depois, **Create**.

O Render dá 750 horas grátis por mês à conta toda, e um mês tem no máximo 744. Chega para **um** servidor sempre ligado: com dois, os dois param antes do fim do mês. Não escreva o endereço da família neste repositório, que é público.
