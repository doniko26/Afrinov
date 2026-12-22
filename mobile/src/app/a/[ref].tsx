import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * [22/12/2026] Lien public d'une annonce : https://market.occaz.sarl/a/AFR-XXXXXX.
 * Android (App Links) ouvre directement l'application sur ce lien ; on envoie alors vers la fiche de l'annonce
 * (l'API accepte la référence à la place de l'identifiant). Sans l'application, le même lien s'ouvre sur le site.
 */
export default function PublicListingLink() {
  const { ref } = useLocalSearchParams<{ ref: string }>();
  return <Redirect href={{ pathname: '/listing/[id]', params: { id: String(ref ?? '') } }} />;
}
