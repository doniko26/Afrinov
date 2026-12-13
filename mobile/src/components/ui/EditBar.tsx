import { View } from 'react-native';
import { useT } from '@/i18n';
import { Button } from './Button';

interface Props {
  editing: boolean;
  saving?: boolean;
  /** vrai quand il y a quelque chose à enregistrer */
  canSave?: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
}

/**
 * Barre du bas des écrans « fiche » : champs fermés par défaut.
 * Lecture : un seul bouton « Modifier ». Édition : « Annuler » + « Enregistrer ».
 */
export function EditBar({ editing, saving, canSave = true, onEdit, onCancel, onSave }: Props) {
  const { t } = useT();
  if (!editing) return <Button variant="indigo" icon="pencil-outline" label={t('common.edit')} onPress={onEdit} />;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Button compact variant="secondary" label={t('common.cancel')} disabled={saving} onPress={onCancel} />
      </View>
      <View style={{ flex: 1.6 }}>
        <Button compact icon="check" label={t('common.save')} loading={saving} disabled={!canSave} onPress={onSave} />
      </View>
    </View>
  );
}
