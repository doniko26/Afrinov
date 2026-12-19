-- [19/12/2026] Connexion par code reçu par e-mail (remplace le bouton Google quand ses clés ne sont plus valides).
-- Seule modification : une valeur de plus dans l'énumération existante "OtpPurpose". Aucune donnée touchée ; relançable sans erreur.
ALTER TYPE "OtpPurpose" ADD VALUE IF NOT EXISTS 'LOGIN';
