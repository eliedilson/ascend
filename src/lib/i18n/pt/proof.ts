import type { Messages } from "../translate";

/** Lighter proof: a photo from the camera, a voice note, and squad confirmation in one tap. */
const proof: Messages = {
  // the challenge page
  "Take a photo": "Tirar uma foto",
  "Choose a photo": "Escolher uma foto",
  "A photo is proof enough. It is made smaller on your phone before it is sent, and only you and the squad mates who confirm it can see it.":
    "Uma foto basta como prova. É reduzida no teu telemóvel antes de ser enviada, e só tu e os colegas de equipa que a confirmam a podem ver.",
  "Or prove it another way": "Ou prova de outra forma",
  "That photo could not be read. Try another one.": "Não foi possível ler essa foto. Tenta outra.",
  "Photo added as proof.": "Foto adicionada como prova.",
  "Open the photo": "Abrir a foto",
  "Photo proof": "Foto de prova",
  "Waiting for a squad mate to confirm your proof. You’ll see the result here and in the squad feed.":
    "À espera de que um colega de equipa confirme a tua prova. Vais ver o resultado aqui e no feed da equipa.",
  "Squad verification needs a squad with at least one other member. Join or grow your squad, or edit a new challenge to use proof instead.":
    "A verificação pela equipa precisa de uma equipa com pelo menos mais um membro. Junta-te a uma equipa ou faz crescer a tua, ou cria um novo desafio que use prova.",
  "With your squad: one squad mate confirms it. Progress and proof are locked until they answer.":
    "Com a tua equipa: basta um colega confirmar. O progresso e a prova ficam bloqueados até responderem.",
  "verified by your squad on {date}": "verificado pela tua equipa a {date}",
  // confirming
  "{owner} says this is done and asks one squad mate to confirm it.": "{owner} diz que isto está feito e pede a um colega de equipa que confirme.",
  "Confirmed. {owner}’s challenge is verified.": "Confirmado. O desafio de {owner} está verificado.",
  "What is missing? One line is enough.": "O que falta? Uma linha chega.",
  "Send it back": "Devolver",
  Confirm: "Confirmar",
  "<owner></owner> says this is done: <title></title>": "<owner></owner> diz que isto está feito: <title></title>",
  "{done} of {target} {unit} logged": "{done} de {target} {unit} registados",
  // the journey
  "What you did, in pictures": "O que fizeste, em imagens",
  "The photos you gave as proof for challenges you verified. Only you can see them.": "As fotos que deste como prova em desafios que verificaste. Só tu as podes ver.",
  "Open “{title}”": "Abrir “{title}”",
  // from the database
  "This challenge is completed when your squad confirms it.": "Este desafio fica concluído quando a tua equipa o confirma.",
  "Squad verification needs a squad with at least one other member.": "A verificação pela equipa precisa de uma equipa com pelo menos mais um membro.",
};

export default proof;
