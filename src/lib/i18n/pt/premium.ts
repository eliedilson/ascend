import type { Messages } from "../translate";

/**
 * Premium paid by hand: the member's page, the payment confirmation, the notes where
 * premium adds something, and the sentences the database raises or stores about payments.
 * The admin area is not translated.
 */
const premium: Messages = {
  // ───────── The member's page
  Premium: "Premium",
  "Premium is not available yet": "O Premium ainda não está disponível",
  "There is nothing to pay for here at the moment. Everything in ASCEND is open to you as it is.": "De momento não há nada para pagar aqui. Tudo na ASCEND está aberto para ti tal como está.",
  "Back to Mission Control": "Voltar ao Centro de Missão",
  "A few extras for people who want them. You pay by transfer, send the receipt here, and a person confirms it.":
    "Alguns extras para quem os quiser. Pagas por transferência, envias aqui o comprovativo e uma pessoa confirma-o.",
  "Your premium": "O teu Premium",
  "Premium is active until {date}.": "O Premium está ativo até {date}.",
  "Premium is not active.": "O Premium não está ativo.",
  "A receipt is waiting for review.": "Há um comprovativo à espera de verificação.",
  "Your last receipt was not accepted.": "O teu último comprovativo não foi aceite.",
  "Reason: {reason}": "Motivo: {reason}",
  "You can send a new one below.": "Podes enviar um novo mais abaixo.",
  "It does not renew by itself. To add more time, send a new receipt; the new period starts when this one ends.":
    "Não se renova sozinho. Para acrescentar tempo, envia um novo comprovativo; o novo período começa quando este terminar.",
  "What premium adds": "O que o Premium acrescenta",
  "More messages with ASCEND AI.": "Mais mensagens com a ASCEND AI.",
  "{m} a day instead of {n}. After that the built-in coach still answers.": "{m} por dia em vez de {n}. Depois disso, o coach incluído continua a responder.",
  "Attachments and spoken conversation with ASCEND AI.": "Anexos e conversa falada com a ASCEND AI.",
  "Send it a picture or a document, or talk with it out loud. Dictating a message by voice stays free.":
    "Envia-lhe uma imagem ou um documento, ou fala com ela em voz alta. Ditar uma mensagem por voz continua a ser gratuito.",
  "Weekly and monthly reports written by ASCEND AI.": "Relatórios semanais e mensais escritos pela ASCEND AI.",
  "Without premium, the same reports are written from your numbers by ASCEND’s built-in rules.":
    "Sem Premium, os mesmos relatórios são escritos a partir dos teus números pelas regras incluídas na ASCEND.",
  "More books of your own in the Library.": "Mais livros teus na Biblioteca.",
  "Up to {m} instead of {n}. Books you already added always stay.": "Até {m} em vez de {n}. Os livros que já adicionaste ficam sempre.",
  "Challenges, proof, squads, XP and levels are free and stay free. Premium never gives XP, levels or rank.":
    "Os desafios, as provas, as equipas, os pontos e os níveis são gratuitos e continuam gratuitos. O Premium nunca dá pontos, níveis nem posição.",
  "How to pay": "Como pagar",
  "The payment details are not here yet. Try again a little later.": "Os dados de pagamento ainda não estão aqui. Tenta de novo daqui a pouco.",
  "Your payment reference": "A tua referência de pagamento",
  "Write this reference in the description of your transfer, so your payment can be matched to you.":
    "Escreve esta referência na descrição da tua transferência, para que o pagamento possa ser associado a ti.",
  Copy: "Copiar",
  Copied: "Copiado",
  "Your receipt": "O teu comprovativo",
  "Send your receipt": "Envia o teu comprovativo",
  "There is no plan to choose right now. Try again a little later.": "De momento não há nenhum plano para escolher. Tenta de novo daqui a pouco.",
  "Your payments": "Os teus pagamentos",
  "Covers {start} to {end}": "Cobre de {start} a {end}",
  Confirmation: "Confirmação",
  "No payments yet": "Ainda não há pagamentos",
  "Receipts you send, and what was decided, are listed here. Only you can see them.": "Os comprovativos que enviares, e o que foi decidido, aparecem aqui. Só tu os podes ver.",
  "Waiting for review": "À espera de verificação",
  Confirmed: "Confirmado",
  "Not accepted": "Não aceite",
  "Withdrawn by ASCEND": "Retirado pela ASCEND",

  // ───────── Sending a receipt
  "{n} month": "{n} mês",
  "{n} months": "{n} meses",
  "The plan you paid for": "O plano que pagaste",
  "The receipt": "O comprovativo",
  "Drop the receipt here, or choose a file": "Larga aqui o comprovativo, ou escolhe um ficheiro",
  "A photo or a PDF, up to 5 MB.": "Uma fotografia ou um PDF, até 5 MB.",
  "Choose a photo (JPG, PNG or WebP) or a PDF of the receipt.": "Escolhe uma fotografia (JPG, PNG ou WebP) ou um PDF do comprovativo.",
  "That file is larger than 5 MB. Choose a smaller one.": "Esse ficheiro tem mais de 5 MB. Escolhe um mais pequeno.",
  "That file is empty. Choose another one.": "Esse ficheiro está vazio. Escolhe outro.",
  "Only you and ASCEND’s admins can see your receipt. It is used to confirm the payment and for nothing else.":
    "Só tu e os administradores da ASCEND podem ver o teu comprovativo. Serve para confirmar o pagamento e para mais nada.",
  "Send receipt": "Enviar comprovativo",
  "Your receipt could not be sent. Try again.": "Não foi possível enviar o teu comprovativo. Tenta novamente.",
  "Your receipt could not be sent. Check your connection and try again.": "Não foi possível enviar o teu comprovativo. Verifica a tua ligação e tenta novamente.",
  "Your receipt could not be withdrawn. Try again.": "Não foi possível retirar o teu comprovativo. Tenta novamente.",
  "Your receipt was sent.": "O teu comprovativo foi enviado.",
  "Your receipt is waiting for review.": "O teu comprovativo está à espera de verificação.",
  "Plan {plan}, sent on {date}. A person checks each receipt; you get a notification as soon as it is done.":
    "Plano {plan}, enviado a {date}. Cada comprovativo é verificado por uma pessoa; recebes uma notificação assim que estiver feito.",
  "Tell us on WhatsApp": "Avisa-nos pelo WhatsApp",
  "Hello. I sent a payment receipt on ASCEND. Reference {reference}, plan {plan}.": "Olá. Enviei um comprovativo de pagamento na ASCEND. Referência {reference}, plano {plan}.",
  "Withdraw the receipt": "Retirar o comprovativo",
  "Withdrawing…": "A retirar…",

  // ───────── What the database says when it refuses (shown with a capital and a full stop)
  "Premium is not available yet.": "O Premium ainda não está disponível.",
  "That plan is not available.": "Esse plano não está disponível.",
  "You already have a receipt waiting for review.": "Já tens um comprovativo à espera de verificação.",
  "The receipt did not arrive; try again.": "O comprovativo não chegou; tenta novamente.",
  "That receipt could not be sent.": "Não foi possível enviar esse comprovativo.",
  "Keep the note under 500 characters.": "Mantém a nota abaixo dos 500 caracteres.",
  "That receipt is no longer waiting for review.": "Esse comprovativo já não está à espera de verificação.",

  // ───────── The payment confirmation
  "Payment confirmation": "Confirmação de pagamento",
  "Back to premium": "Voltar ao Premium",
  "Print or save as PDF": "Imprimir ou guardar como PDF",
  Number: "Número",
  Issued: "Emitida a",
  Member: "Membro",
  Plan: "Plano",
  Amount: "Valor",
  "Payment reference": "Referência de pagamento",
  "Period covered": "Período abrangido",
  "{start} to {end}": "{start} a {end}",
  "This confirms that the payment above was received and that premium features are active on this account for the period covered.":
    "Confirma-se que o pagamento acima foi recebido e que as funcionalidades Premium estão ativas nesta conta durante o período abrangido.",
  "This is a confirmation of payment, not a tax invoice. Premium does not renew by itself.": "Isto é uma confirmação de pagamento, não uma fatura fiscal. O Premium não se renova sozinho.",

  // ───────── On the profile, and where premium adds something
  "Only you can see this.": "Só tu podes ver isto.",
  "Manage premium": "Gerir o Premium",
  "See premium": "Ver o Premium",
  "<a>See premium</a>": "<a>Ver o Premium</a>",
  "You have used today’s {n} messages with ASCEND AI, so the built-in coach is answering from your data. <a>Premium</a> raises the daily allowance to {m}.":
    "Já usaste as {n} mensagens de hoje com a ASCEND AI, por isso é o coach incluído que está a responder com base nos teus dados. O <a>Premium</a> aumenta o limite diário para {m}.",
  "Attach a file or picture (part of premium)": "Anexar um ficheiro ou uma imagem (faz parte do Premium)",
  "Talk with ASCEND AI (part of premium)": "Falar com a ASCEND AI (faz parte do Premium)",
  "Attachments are part of premium. <a>See premium</a>": "Os anexos fazem parte do Premium. <a>Ver o Premium</a>",
  "Spoken conversation is part of premium. Dictating by voice stays free. <a>See premium</a>":
    "A conversa falada faz parte do Premium. Ditar por voz continua a ser gratuito. <a>Ver o Premium</a>",
  "Attachments are part of premium. Your message was not sent.": "Os anexos fazem parte do Premium. A tua mensagem não foi enviada.",
  "This commentary was written from your numbers by ASCEND’s built-in rules. <a>Premium</a> adds the report written by ASCEND AI.":
    "Este comentário foi escrito a partir dos teus números pelas regras incluídas na ASCEND. O <a>Premium</a> acrescenta o relatório escrito pela ASCEND AI.",
  "Without premium you can keep up to {n} books of your own. Premium raises this to {m}.": "Sem Premium podes ter até {n} livros teus. O Premium aumenta este limite para {m}.",
  "Without premium you can keep up to {n} books of your own. <a>Premium</a> raises this to {m}. The books you already have stay.":
    "Sem Premium podes ter até {n} livros teus. O <a>Premium</a> aumenta este limite para {m}. Os livros que já tens ficam.",

  // ───────── Notifications the database writes about payments and premium
  "A payment receipt is waiting for review": "Há um comprovativo de pagamento à espera de verificação",
  "Plan: {plan}. Open Payments in the admin area to review it.": "Plano: {plan}. Abre Payments na área de administração para o verificares.",
  "Your payment was confirmed": "O teu pagamento foi confirmado",
  "Premium is active until {date}. Your confirmation is ready.": "O Premium está ativo até {date}. A tua confirmação está pronta.",
  "Your payment receipt was not accepted": "O teu comprovativo de pagamento não foi aceite",
  "A payment confirmation was withdrawn": "Uma confirmação de pagamento foi retirada",
  "Your premium was updated": "O teu Premium foi atualizado",
  "Your premium has ended": "O teu Premium terminou",
  "An ASCEND admin ended it. Everything you made is still here.": "Um administrador da ASCEND terminou-o. Tudo o que fizeste continua aqui.",
  "Everything you made is still here, and the free features stay as they are.": "Tudo o que fizeste continua aqui, e as funcionalidades gratuitas ficam como estão.",
  "Your premium ends tomorrow": "O teu Premium termina amanhã",
  "Your premium ends in {n} days": "O teu Premium termina dentro de {n} dias",
  "It ends on {date} and does not renew by itself. Everything you made stays.": "Termina a {date} e não se renova sozinho. Tudo o que fizeste fica.",
  "A question about a payment? <a>Contact us</a>.": "Uma dúvida sobre um pagamento? <a>Fala connosco</a>.",
};
export default premium;
