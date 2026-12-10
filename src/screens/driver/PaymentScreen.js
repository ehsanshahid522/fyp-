import React, { useEffect, useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View, Text, StyleSheet, ScrollView } from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { Header } from '../../components/Header';
import Ionicons from '@expo/vector-icons/Ionicons';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';

const formatAmount = (value, currency) => {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return `${currency} ${amount.toLocaleString()}`;
};

export default function PaymentMethodsScreen({ route, navigation }) {
  const { token } = useAuth();
  const initialRequest = route?.params?.request || null;
  const routeRequestId = route?.params?.requestId || initialRequest?.id || initialRequest?._id;
  const currency = route?.params?.currency || 'PKR';
  const [request, setRequest] = useState(initialRequest);
  const [activeRequestId, setActiveRequestId] = useState(routeRequestId || null);
  const [loading, setLoading] = useState(true);
  const [requestLoaded, setRequestLoaded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const fetchRequest = async () => {
      if (!token) {
        setError('Sign in to load this service request payment.');
        setLoading(false);
        return;
      }

      setActiveRequestId(null);
      setRequest(null);
      setRequestLoaded(false);
      setLoading(true);
      setError('');
      try {
        let selectedRequestId = routeRequestId;
        if (!selectedRequestId) {
          const driverRequestsResponse = await fetch(`${API_URL}/requests/driver`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const driverRequestsData = await driverRequestsResponse.json();
          if (!driverRequestsResponse.ok || !Array.isArray(driverRequestsData.requests)) {
            throw new Error(driverRequestsData.message || 'Unable to find your completed service requests.');
          }

          const unpaidCompletedRequests = driverRequestsData.requests
            .filter((item) => (
              String(item.status || '').toUpperCase() === 'COMPLETED'
              && String(item.paymentStatus || '').toUpperCase() === 'UNPAID'
            ))
            .sort((left, right) => (
              new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
            ));

          const latestUnpaidRequest = unpaidCompletedRequests[0];
          selectedRequestId = latestUnpaidRequest?.id || latestUnpaidRequest?._id;
          if (!selectedRequestId) {
            throw new Error('No completed unpaid service request was found for this driver.');
          }
        }

        const response = await fetch(`${API_URL}/requests/${encodeURIComponent(selectedRequestId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok || !data.request) {
          throw new Error(data.message || 'Unable to load payment details.');
        }
        if (active) {
          setRequest(data.request);
          setActiveRequestId(selectedRequestId);
          setRequestLoaded(true);
        }
      } catch (fetchError) {
        if (active) setError(fetchError.message || 'Unable to load payment details.');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchRequest();
    return () => {
      active = false;
    };
  }, [routeRequestId, token]);

  const serviceChargeValue = request?.cost ?? route?.params?.serviceCharges;
  const storedSecurityFee = request?.securityFee ?? route?.params?.securityFee;
  const securityFeeValue = Number(storedSecurityFee) > 0 || !Number(serviceChargeValue)
    ? storedSecurityFee
    : Math.round(Number(serviceChargeValue) * 0.1);
  const serviceCharges = formatAmount(serviceChargeValue, currency);
  const securityFee = formatAmount(securityFeeValue, currency);
  const calculatedTotal =
    serviceChargeValue !== undefined && serviceChargeValue !== null
      && securityFeeValue !== undefined && securityFeeValue !== null
      ? Number(serviceChargeValue) + Number(securityFeeValue)
      : null;
  const totalAmount = formatAmount(
    request?.totalAmount > 0 ? request.totalAmount : calculatedTotal ?? route?.params?.totalAmount,
    currency
  );
  const paymentStatus = request?.paymentStatus || route?.params?.paymentStatus || null;
  const isCompleted = String(request?.status || '').toUpperCase() === 'COMPLETED';
  const pendingAmountLabel = 'To be determined';

  const confirmCashPayment = async () => {
    if (!activeRequestId || !token) {
      setError('A signed-in account and service request are required to confirm payment.');
      return;
    }

    setConfirming(true);
    setError('');
    try {
      const response = await fetch(
        `${API_URL}/requests/${encodeURIComponent(activeRequestId)}/confirm-payment`,
        {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await response.json();
      if (!response.ok || !data.success || !data.request || data.request.paymentStatus !== 'PAID') {
        throw new Error(data.message || 'Unable to confirm cash payment.');
      }
      setRequest(data.request);
    } catch (confirmError) {
      setError(confirmError.message || 'Unable to confirm cash payment.');
    } finally {
      setConfirming(false);
    }
  };

  const rateMechanic = () => {
    navigation.navigate('Feedback', {
      requestId: activeRequestId,
      mechanicId: request?.mechanicId,
      mechanicName: request?.mechanicName,
      serviceType: request?.serviceType,
    });
  };

  return (
    <ScreenWrapper useSafeArea>
      <Header title="Cash Payment" showBack />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {loading ? (
          <ActivityIndicator size="large" color="#F97316" style={styles.loading} />
        ) : null}
        {!!error && (
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
        )}
        <View style={styles.methodCard}>
          <View style={styles.cashIcon}>
            <Ionicons name="cash-outline" size={26} color="#F97316" />
          </View>
          <View style={styles.methodCopy}>
            <Text style={styles.methodTitle}>Cash</Text>
            <Text style={styles.methodDescription}>Your only available payment method</Text>
          </View>
          <View style={styles.selectedBadge}>
            <Ionicons name="checkmark-circle" size={20} color="#10B981" />
            <Text style={styles.selectedText}>Selected</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Service Charges</Text>
        <View style={styles.feeCard}>
          <View style={styles.feeIcon}>
            <Ionicons name="construct-outline" size={20} color="#3B82F6" />
          </View>
          <View style={styles.feeCopy}>
            <Text style={styles.feeTitle}>Service Charges</Text>
            <Text style={styles.feeDescription}>Charges for the requested roadside service</Text>
          </View>
          <Text style={styles.feeAmount}>{serviceCharges || pendingAmountLabel}</Text>
        </View>

        <Text style={styles.sectionTitle}>Security Fee</Text>
        <View style={styles.feeCard}>
          <View style={[styles.feeIcon, styles.securityIcon]}>
            <Ionicons name="shield-checkmark-outline" size={20} color="#F97316" />
          </View>
          <View style={styles.feeCopy}>
            <Text style={styles.feeTitle}>Security Fee</Text>
            <Text style={styles.feeDescription}>10% of the service charge, rounded to the nearest PKR</Text>
          </View>
          <Text style={styles.feeAmount}>{securityFee || pendingAmountLabel}</Text>
        </View>

        <Text style={styles.sectionTitle}>Payment Summary</Text>
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Service Charges</Text>
            <Text style={styles.summaryValue}>{serviceCharges || pendingAmountLabel}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Security Fee</Text>
            <Text style={styles.summaryValue}>{securityFee || pendingAmountLabel}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryRow}>
            <Text style={styles.totalLabel}>Total Amount</Text>
            <Text style={styles.totalAmount}>{totalAmount || pendingAmountLabel}</Text>
          </View>
        </View>

        <View style={styles.cashNotice}>
          <Ionicons name="information-circle-outline" size={21} color="#3B82F6" />
          <Text style={styles.cashNoticeText}>
            Confirm only after you have paid the mechanic in cash.
          </Text>
        </View>

        <View style={styles.paymentStatusCard}>
          <Text style={styles.paymentStatusLabel}>Payment Status</Text>
          <Text style={[
            styles.paymentStatusValue,
            paymentStatus === 'PAID' ? styles.paidStatus : styles.unpaidStatus,
          ]}>
            {paymentStatus || (loading ? 'Loading request...' : 'No eligible request found')}
          </Text>
        </View>

        {activeRequestId && requestLoaded && isCompleted && paymentStatus !== 'PAID' ? (
          <TouchableOpacity
            style={[styles.confirmButton, (loading || confirming) && styles.buttonDisabled]}
            onPress={confirmCashPayment}
            disabled={loading || confirming}
            accessibilityRole="button"
          >
            {confirming ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.confirmButtonText}>Confirm Cash Payment</Text>
            )}
          </TouchableOpacity>
        ) : null}

        {activeRequestId && request && !isCompleted ? (
          <Text style={styles.pendingNote}>Payment confirmation will be available after the service is completed.</Text>
        ) : null}

        {paymentStatus === 'PAID' && activeRequestId ? (
          <TouchableOpacity
            style={styles.rateButton}
            onPress={rateMechanic}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={styles.confirmButtonText}>Rate Mechanic</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 48 },
  loading: { marginVertical: 16 },
  errorText: {
    color: '#FCA5A5',
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderRadius: 10,
    marginBottom: 16,
    padding: 12,
    lineHeight: 19,
  },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(249,115,22,0.08)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.3)',
    marginBottom: 24,
  },
  cashIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(249,115,22,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  methodCopy: { flex: 1 },
  methodTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '700' },
  methodDescription: { color: '#94A3B8', fontSize: 12, marginTop: 3 },
  selectedBadge: { alignItems: 'center', marginLeft: 8 },
  selectedText: { color: '#10B981', fontSize: 10, fontWeight: '700', marginTop: 2 },
  sectionTitle: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
    marginTop: 4,
  },
  feeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  feeIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(59,130,246,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  securityIcon: { backgroundColor: 'rgba(249,115,22,0.12)' },
  feeCopy: { flex: 1, marginRight: 8 },
  feeTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  feeDescription: { color: '#94A3B8', fontSize: 11, lineHeight: 16, marginTop: 3 },
  feeAmount: { color: '#F8FAFC', fontSize: 13, fontWeight: '700', textAlign: 'right' },
  summaryCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    gap: 12,
  },
  summaryLabel: { color: '#CBD5E1', fontSize: 14 },
  summaryValue: { color: '#F8FAFC', fontSize: 14, fontWeight: '600', textAlign: 'right' },
  summaryDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginVertical: 5 },
  totalLabel: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  totalAmount: { color: '#F97316', fontSize: 18, fontWeight: '800', textAlign: 'right' },
  cashNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(59,130,246,0.08)',
    borderRadius: 12,
    padding: 14,
    marginTop: 18,
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.18)',
  },
  cashNoticeText: { color: '#CBD5E1', fontSize: 13, lineHeight: 19, flex: 1 },
  paymentStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
  },
  paymentStatusLabel: { color: '#CBD5E1', fontSize: 14 },
  paymentStatusValue: { fontSize: 14, fontWeight: '700' },
  paidStatus: { color: '#10B981' },
  unpaidStatus: { color: '#F59E0B' },
  confirmButton: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  buttonDisabled: { opacity: 0.6 },
  confirmButtonText: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  rateButton: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  pendingNote: { color: '#94A3B8', fontSize: 13, lineHeight: 19, marginTop: 16 },
});
