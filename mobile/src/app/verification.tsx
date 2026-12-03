import { useState } from 'react';
import { Alert, Image, View } from 'react-native';
import { router } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Verification, MeApi, type PickedFile } from '@/api/endpoints';
import { errorMessage } from '@/api/client';
import type { BusinessDocType, IdentityDocType, VerificationState } from '@/api/types';
import { useT } from '@/i18n';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { colors, radius, shadow } from '@/theme';
import { AppText, Button, Card, Chip, Header, InfoBox, Input, Pill, PressableScale, Screen, Skeleton } from '@/components/ui';

const ID_TYPES: IdentityDocType[] = ['ID_CARD', 'PASSPORT', 'DRIVING_LICENSE', 'RESIDENCE_PERMIT'];
const BIZ_TYPES: BusinessDocType[] = ['RCCM', 'TAX_ID', 'TRADE_LICENSE', 'ADDRESS_PROOF', 'OTHER'];

const STATE_UI: Record<VerificationState, { icon: 'shield-alert-outline' | 'clock-outline' | 'shield-check' | 'close-octagon-outline'; bg: string; fg: string; grad: string }> = {
  NONE: { icon: 'shield-alert-outline', bg: colors.warningSoft, fg: '#A9740C', grad: colors.warning },
  PENDING: { icon: 'clock-outline', bg: colors.primarySoft, fg: colors.primaryDark, grad: colors.primary },
  VERIFIED: { icon: 'shield-check', bg: colors.successSoft, fg: colors.successDark, grad: colors.success },
  REJECTED: { icon: 'close-octagon-outline', bg: colors.dangerSoft, fg: colors.dangerDark, grad: colors.danger },
};

/** Prend une photo (ou en choisit une dans la galerie) et la renvoie comme fichier à envoyer. */
async function capture(opts: { cameraOnly?: boolean; front?: boolean; label: string; camera: string; gallery: string; cancel: string }): Promise<PickedFile | null> {
  const pick = (camera: boolean) =>
    new Promise<PickedFile | null>((resolve) => {
      void (async () => {
        const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return resolve(null);
        const res = camera
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, cameraType: opts.front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (res.canceled) return resolve(null);
        const a = res.assets[0];
        resolve({ uri: a.uri, name: a.fileName ?? `doc_${Date.now()}.jpg`, mimeType: a.mimeType ?? 'image/jpeg', file: a.file });
      })();
    });
  if (opts.cameraOnly) return pick(true);
  return new Promise((resolve) => {
    Alert.alert(opts.label, undefined, [
      { text: opts.camera, onPress: () => void pick(true).then(resolve) },
      { text: opts.gallery, onPress: () => void pick(false).then(resolve) },
      { text: opts.cancel, style: 'cancel', onPress: () => resolve(null) },
    ]);
  });
}

function PhotoTile({ label, hint, icon, file, onPress, aspect = 1.55 }: { label: string; hint?: string; icon: 'card-account-details-outline' | 'card-bulleted-outline' | 'face-recognition'; file: PickedFile | null; onPress: () => void; aspect?: number }) {
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.white, borderWidth: 2, borderStyle: file ? 'solid' : 'dashed', borderColor: file ? colors.success : colors.borderStrong, aspectRatio: aspect, alignItems: 'center', justifyContent: 'center' }, shadow.soft]}>
        {file ? (
          <>
            <Image source={{ uri: file.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.success, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
              <MaterialCommunityIcons name="check" size={14} color={colors.white} />
              <AppText variant="tiny" color={colors.white}>{label}</AppText>
            </View>
          </>
        ) : (
          <View style={{ alignItems: 'center', gap: 6, paddingHorizontal: 16 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name={icon} size={30} color={colors.primaryDark} />
            </View>
            <AppText variant="title" center>{label}</AppText>
            {hint ? <AppText variant="small" center>{hint}</AppText> : null}
          </View>
        )}
      </View>
    </PressableScale>
  );
}

export default function VerificationScreen() {
  const { t, te } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user);
  const q = useQuery({ queryKey: ['verification'], queryFn: Verification.status });
  const [docType, setDocType] = useState<IdentityDocType>('ID_CARD');
  const [front, setFront] = useState<PickedFile | null>(null);
  const [back, setBack] = useState<PickedFile | null>(null);
  const [selfie, setSelfie] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);

  const [bizType, setBizType] = useState<BusinessDocType>('RCCM');
  const [bizNumber, setBizNumber] = useState('');
  const [bizFile, setBizFile] = useState<PickedFile | null>(null);
  const [bizBusy, setBizBusy] = useState(false);

  const labels = { camera: t('verif.camera'), gallery: t('verif.gallery'), cancel: t('common.cancel') };
  const info = q.data;
  const status: VerificationState = info?.identity.status ?? 'NONE';
  const ui = STATE_UI[status];
  const editable = status === 'NONE' || status === 'REJECTED';
  const needSelfie = info?.identity.requireSelfie ?? true;
  const needBack = docType !== 'PASSPORT';
  const ready = Boolean(front) && (!needBack || Boolean(back)) && (!needSelfie || Boolean(selfie));
  const isPro = user?.accountType === 'PROFESSIONAL';

  const refresh = async () => {
    await q.refetch();
    const me = await MeApi.get().catch(() => null);
    if (me) useAuth.getState().setUser(me);
    void qc.invalidateQueries({ queryKey: ['me-stats'] });
  };

  const submit = async () => {
    if (!ready || !front) return toast.error(t('verif.incomplete'));
    setBusy(true);
    try {
      await Verification.submitIdentity({ documentType: docType, challengeCode: needSelfie ? info?.identity.challengeCode : undefined, front, back: needBack ? back ?? undefined : undefined, selfie: needSelfie ? selfie ?? undefined : undefined });
      toast.success(t('verif.sent'));
      setFront(null); setBack(null); setSelfie(null);
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBusy(false);
    }
  };

  const sendBusiness = async () => {
    if (!bizFile) return toast.error(t('verif.incomplete'));
    setBizBusy(true);
    try {
      await Verification.submitBusinessDocument(bizType, bizFile, bizNumber.trim() || undefined);
      toast.success(t('verif.sent'));
      setBizFile(null); setBizNumber('');
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setBizBusy(false);
    }
  };

  const stateLabel: Record<VerificationState, string> = { NONE: t('verif.state.NONE'), PENDING: t('verif.state.PENDING'), VERIFIED: t('verif.state.VERIFIED'), REJECTED: t('verif.state.REJECTED') };
  const stateBody: Record<VerificationState, string> = { NONE: t('verif.body.NONE'), PENDING: t('verif.body.PENDING'), VERIFIED: t('verif.body.VERIFIED'), REJECTED: t('verif.body.REJECTED') };

  return (
    <Screen
      keyboard
      onRefresh={() => { void refresh(); }}
      refreshing={q.isRefetching}
      header={<Header back title={t('verif.title')} />}
      footer={editable && info ? <Button label={t('verif.submit')} icon="shield-check-outline" disabled={!ready} loading={busy} onPress={submit} /> : undefined}
    >
      {q.isLoading ? <><Skeleton height={140} r={radius.lg} /><Skeleton height={220} r={radius.lg} /></> : null}
      {q.isError ? <InfoBox tone="warning" text={t('common.unknownError')} /> : null}

      {info ? (
        <>
          <Animated.View entering={FadeInDown.springify().damping(18)} style={[{ backgroundColor: ui.bg, borderRadius: radius.xl, padding: 20, flexDirection: 'row', gap: 16, alignItems: 'center' }, shadow.soft]}>
            <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: ui.grad, alignItems: 'center', justifyContent: 'center' }}>
              <MaterialCommunityIcons name={ui.icon} size={32} color={colors.white} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="h2" color={ui.fg}>{stateLabel[status]}</AppText>
              <AppText variant="small" color={colors.inkStrong}>{stateBody[status]}</AppText>
            </View>
          </Animated.View>

          {status === 'REJECTED' && info.identity.rejectionReason ? <InfoBox tone="warning" icon="alert-circle-outline" text={t('verif.rejectedReason', { reason: info.identity.rejectionReason })} /> : null}

          {editable ? (
            <>
              <InfoBox text={t('verif.why')} icon="shield-lock-outline" />

              <Card>
                <AppText variant="title">{t('verif.step1')}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {ID_TYPES.map((x) => <Chip key={x} label={te(`verif.idType.${x}`)} selected={docType === x} onPress={() => setDocType(x)} />)}
                </View>
                <View style={{ gap: 12, marginTop: 14 }}>
                  <PhotoTile label={t('verif.front')} hint={t('verif.frontHint')} icon="card-account-details-outline" file={front} onPress={async () => setFront((await capture({ label: t('verif.front'), ...labels })) ?? front)} />
                  {needBack ? <PhotoTile label={t('verif.back')} hint={t('verif.backHint')} icon="card-bulleted-outline" file={back} onPress={async () => setBack((await capture({ label: t('verif.back'), ...labels })) ?? back)} /> : null}
                </View>
              </Card>

              {needSelfie ? (
                <Card delay={60}>
                  <AppText variant="title">{t('verif.step2')}</AppText>
                  <AppText variant="small" style={{ marginTop: 4 }}>{t('verif.selfieBody')}</AppText>
                  <View style={{ alignItems: 'center', marginVertical: 14, paddingVertical: 14, borderRadius: radius.lg, backgroundColor: colors.warningSoft }}>
                    <AppText variant="caption" color="#A9740C">{t('verif.codeLabel')}</AppText>
                    <AppText style={{ fontSize: 44, lineHeight: 54, letterSpacing: 12, fontFamily: 'Nunito_800ExtraBold' }} color={colors.inkStrong}>{info.identity.challengeCode}</AppText>
                    <AppText variant="tiny" color="#A9740C">{t('verif.codeToday')}</AppText>
                  </View>
                  <PhotoTile label={t('verif.selfie')} hint={t('verif.selfieHint')} icon="face-recognition" aspect={1.2} file={selfie} onPress={async () => setSelfie((await capture({ cameraOnly: true, front: true, label: t('verif.selfie'), ...labels })) ?? selfie)} />
                </Card>
              ) : null}
            </>
          ) : null}

          {isPro || info.business.required ? (
            <Card delay={90}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <MaterialCommunityIcons name="domain" size={24} color={colors.primaryDark} />
                <AppText variant="title" style={{ flex: 1 }}>{t('verif.business')}</AppText>
                {info.business.required && !info.business.documents.some((d) => d.status !== 'REJECTED') ? <Pill label={t('verif.required')} color={colors.dangerDark} bg={colors.dangerSoft} /> : null}
              </View>
              <AppText variant="small" style={{ marginTop: 4 }}>{t('verif.businessBody')}</AppText>

              {info.business.documents.map((d) => {
                const s = STATE_UI[d.status];
                return (
                  <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 8 }}>
                    <MaterialCommunityIcons name="file-document-outline" size={24} color={colors.inkSoft} />
                    <View style={{ flex: 1 }}>
                      <AppText variant="smallStrong">{te(`verif.bizType.${d.docType}`)}</AppText>
                      {d.number ? <AppText variant="caption">{d.number}</AppText> : null}
                      {d.status === 'REJECTED' && d.rejectionReason ? <AppText variant="caption" color={colors.dangerDark}>{d.rejectionReason}</AppText> : null}
                    </View>
                    <Pill label={stateLabel[d.status]} color={s.fg} bg={s.bg} />
                  </View>
                );
              })}

              <View style={{ gap: 12, marginTop: 14 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {BIZ_TYPES.map((x) => <Chip key={x} label={te(`verif.bizType.${x}`)} selected={bizType === x} onPress={() => setBizType(x)} />)}
                </View>
                <Input label={t('verif.docNumber')} value={bizNumber} onChangeText={setBizNumber} autoCapitalize="characters" />
                <PhotoTile label={t('verif.docPhoto')} hint={t('verif.docPhotoHint')} icon="card-bulleted-outline" aspect={1.8} file={bizFile} onPress={async () => setBizFile((await capture({ label: t('verif.docPhoto'), ...labels })) ?? bizFile)} />
                <Button small variant="indigo" icon="upload" label={t('verif.sendDoc')} disabled={!bizFile} loading={bizBusy} onPress={sendBusiness} />
              </View>
            </Card>
          ) : null}

          {status === 'VERIFIED' ? <Button variant="secondary" icon="storefront-outline" label={t('verif.goPublish')} onPress={() => router.replace('/publish/new')} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
