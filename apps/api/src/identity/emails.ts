import type { MailMessage } from "../mail/mailer.js";

export function verificationEmail(to: string, firstName: string, link: string): MailMessage {
  return {
    to,
    subject: "Confirmez votre adresse e-mail",
    text: `Bonjour ${firstName},

Pour activer votre compte Locauto, confirmez votre adresse e-mail en ouvrant ce lien (valable 24 heures) :
${link}

Si vous n'êtes pas à l'origine de cette inscription, ignorez ce message.`,
  };
}

export function alreadyRegisteredEmail(to: string, loginLink: string): MailMessage {
  return {
    to,
    subject: "Vous avez déjà un compte Locauto",
    text: `Bonjour,

Quelqu'un a tenté de créer un compte Locauto avec cette adresse, mais un compte existe déjà.
Pour vous connecter : ${loginLink}
Mot de passe oublié ? Utilisez « Mot de passe oublié » sur la page de connexion.

Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
  };
}

export function passwordResetEmail(to: string, link: string): MailMessage {
  return {
    to,
    subject: "Réinitialisation de votre mot de passe",
    text: `Bonjour,

Pour choisir un nouveau mot de passe, ouvrez ce lien (valable 1 heure) :
${link}

Toutes vos sessions ouvertes seront fermées. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.`,
  };
}
