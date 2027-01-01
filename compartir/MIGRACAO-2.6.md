# Passar da 2.5 para a 2.6

Não há comandos de base de dados para correr. O servidor cria o que falta quando arranca e não apaga nem recria nada.

## O que é acrescentado

| Onde | O quê | Registos antigos |
|---|---|---|
| `tasks` | campos de texto `priority` e `color` | ficam vazios: «Sem prioridade» e sem cor |
| Eventos do calendário | linha `X-PINN-COLOR` dentro do evento | sem a linha, usam a cor do calendário |
| `diary_entries` (nova) | Diário Emocional: família, autor, dia, emoção, humor, texto, fotografias | começa vazia. As Pequenas Vitórias não são lidas nem copiadas |
| `shopping_images` (nova) | imagens das listas: família, quem a pôs, lista, ficheiro | começa vazia |
| Dados da família | as seis lojas, com códigos `store-lidl`, `store-aldi`… | só entram as que faltam; as listas existentes ficam iguais |

As duas coleções novas não têm acesso direto. Tudo passa pelo servidor, que confirma a família, a autoria e a sessão. O Supabase só guarda a cópia da base de dados e dos ficheiros do servidor; a app não fala com ele, por isso não há regras RLS a criar.

## Ordem

1. Cópia de segurança do servidor.
2. Publicar a aplicação. O servidor reinicia e cria os campos e as coleções.
3. Ver no registo `[Diary] Collection "diary_entries" created.` e `[Shopping pictures] Collection "shopping_images" created.`
4. Nas Definições, atualizar os módulos Casa, Crianças, Escola e Viaturas (só mudaram textos).

## Voltar atrás

Publicar outra vez a 2.5. Ela ignora os campos e as coleções novas, e os dados da 2.6 continuam guardados para quando se voltar à 2.6. Atenção:

- na 2.5, guardar uma tarefa ou um evento pode tirar a cor e a prioridade desse registo;
- a 2.5 pode voltar a apagar as tarefas concluídas há mais dias do que o prazo que a família tinha escolhido;
- se algo correr mal com os dados, repor a cópia do passo 1.
