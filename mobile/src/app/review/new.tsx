import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Reviews } from '@/api/endpoints';
import type { ReviewContext } from '@/api/types';
import { errorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { AppText, Button, Header, Input, Screen, StarInput } from '@/components/ui';
import { Illustration } from '@/components/illustrations/Illustration';

export default function NewReview() {
  const { t, te } = useT();
  const qc = useQueryClient();
  const p = useLocalSearchParams<{ targetUserId: string; context: ReviewContext; orderId?: string; deliveryId?: string; proTargetId?: string; listingId?: string; title?: string }>();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      await Reviews.create({
        targetUserId: p.targetUserId,
        context: p.context,
        rating,
        comment: comment.trim() || undefined,
        orderId: p.orderId || undefined,
        deliveryId: p.deliveryId || undefined,
        proTargetId: p.proTargetId || undefined,
        listingId: p.listingId || undefined,
      });
      toast.success(t('reviews.thanks'));
      void qc.invalidateQueries({ queryKey: ['pending-reviews'] });
      void qc.invalidateQueries({ queryKey: ['orders'] }); // « Laisser un avis » disparaît
      router.back();
    } catch (e) {
      toast.error(errorMessage(e, t('common.unknownError')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen keyboard header={<Header back title={t('reviews.title')} />} footer={<Button label={t('reviews.submit')} disabled={!rating} loading={loading} onPress={submit} />}>
      <Illustration kind="favorites" size={200} />
      <AppText variant="h2" center>{te(`reviewContext.${p.context}`)}{p.title ? ` · ${p.title}` : ''}</AppText>
      <AppText variant="smallStrong" center>{t('reviews.rate')}</AppText>
      <StarInput value={rating} onChange={setRating} />
      <Input label={t('reviews.comment')} multiline value={comment} onChangeText={setComment} maxLength={1500} />
    </Screen>
  );
}
