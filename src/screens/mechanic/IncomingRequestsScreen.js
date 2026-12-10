import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, Alert, ScrollView
} from 'react-native';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { Header } from '../../components/Header';
import { colors, typography, spacing, borderRadius } from '../../theme/theme';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';
import Ionicons from '@expo/vector-icons/Ionicons';

const requestFilters = ['All', 'Pending', 'Accepted', 'Completed'];

const getRequestId = (request) => request.id || request._id;
const getRequestStatus = (request) => (request.status || '').toUpperCase();

const getRequestLocation = (location) => {
  if (typeof location === 'string') return location || 'Not available';
  return location?.address || 'Not available';
};

const getVehicleName = (request) => {
  if (typeof request.vehicleDetails === 'string' && request.vehicleDetails.trim()) {
    return request.vehicleDetails;
  }
  const v = request.vehicleDetails || request.vehicleInfo || {};
  const name = [v.make, v.model, v.plateNumber ? `(${v.plateNumber})` : ''].filter(Boolean).join(' ');
  return name || 'Not specified';
};

const formatDateTime = (value) => {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
};

const getStatusLabel = (status) => {
  if (status === 'IN_PROGRESS') return 'In Progress';
  if (!status) return 'Unknown';
  return status.charAt(0) + status.slice(1).toLowerCase();
};

const matchesFilter = (request, filter) => {
  if (filter === 'All') return true;
  const status = getRequestStatus(request);
  if (filter === 'Accepted') return status === 'ACCEPTED' || status === 'IN_PROGRESS';
  return status === filter.toUpperCase();
};

export default function IncomingRequestsScreen({ navigation }) {
  const { token } = useAuth();
  const [requests, setRequests] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [error, setError] = useState('');

  const fetchIncoming = useCallback(async () => {
    setError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [pendingRes, myJobsRes] = await Promise.all([
        fetch(`${API_URL}/requests/pending`, { headers }),
        fetch(`${API_URL}/requests/mechanic`, { headers }),
      ]);

      const pendingData = await pendingRes.json();
      const myJobsData = await myJobsRes.json();

      if (!pendingRes.ok && !myJobsRes.ok) {
        setError(pendingData.message || myJobsData.message || 'Unable to load requests.');
        setRequests([]);
        return;
      }

      const pendingList = Array.isArray(pendingData.requests) ? pendingData.requests : [];
      const myJobsList = Array.isArray(myJobsData.requests) ? myJobsData.requests : [];

      const map = new Map();
      [...pendingList, ...myJobsList].forEach((item) => {
        const id = getRequestId(item);
        if (id) map.set(id, item);
      });

      const merged = Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      setRequests(merged);
    } catch (err) {
      console.error(err);
      setError('Network error while fetching requests.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    fetchIncoming();
  }, [fetchIncoming]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchIncoming();
  };

  const handleAccept = async (requestId) => {
    if (!requestId) return;
    setActionId(requestId);
    try {
      const response = await fetch(`${API_URL}/requests/${requestId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'ACCEPTED' }),
      });
      const data = await response.json();
      if (response.ok) {
        Alert.alert('Request Accepted!', 'You are now assigned to this roadside job.', [
          {
            text: 'Open Job Details',
            onPress: () => navigation?.navigate?.('RequestDetails', { requestId }),
          },
        ]);
        fetchIncoming();
      } else {
        Alert.alert('Unable to Accept', data.message || 'Could not accept request.');
      }
    } catch (err) {
      console.error(err);
      Alert.alert('Error', 'Network error while accepting request.');
    } finally {
      setActionId(null);
    }
  };

  const handleDismiss = (requestId) => {
    setDismissedIds((prev) => [...prev, requestId]);
  };

  const openRequestDetails = (request) => {
    const requestId = getRequestId(request);
    if (!requestId) return;
    navigation.navigate('RequestDetails', { requestId });
  };

  const renderItem = ({ item }) => {
    const requestId = getRequestId(item);
    const status = getRequestStatus(item);
    const isPending = status === 'PENDING';
    const isBusy = actionId === requestId;

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.serviceBadge}>
            <Text style={styles.serviceText}>{item.serviceType || 'Roadside Assistance'}</Text>
          </View>
          <View style={[styles.statusBadge, getStatusStyle(status)]}>
            <Text style={[styles.statusText, getStatusTextStyle(status)]}>{getStatusLabel(status)}</Text>
          </View>
        </View>

        <Text style={styles.driverName}>{item.driverName || `Request #${String(requestId).slice(-6)}`}</Text>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Vehicle</Text>
          <Text style={styles.detailValue}>{getVehicleName(item)}</Text>
        </View>
        {item.notes ? <Text style={styles.notesText}>{item.notes}</Text> : null}
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Location</Text>
          <Text style={styles.detailValue}>{getRequestLocation(item.location)}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Requested</Text>
          <Text style={styles.detailValue}>{formatDateTime(item.createdAt)}</Text>
        </View>

        {isPending && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.btn, styles.acceptBtn]}
              onPress={() => handleAccept(requestId)}
              disabled={isBusy}
              activeOpacity={0.8}
            >
              {isBusy ? (
                <ActivityIndicator color={colors.white} size="small" />
              ) : (
                <Text style={styles.acceptBtnText}>Accept Job</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, styles.rejectBtn]}
              onPress={() => handleDismiss(requestId)}
              disabled={isBusy}
              activeOpacity={0.8}
            >
              <Text style={styles.rejectBtnText}>Skip</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={styles.detailsBtn}
          onPress={() => openRequestDetails(item)}
          activeOpacity={0.75}
        >
          <Text style={styles.detailsBtnText}>View Details</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
        </TouchableOpacity>
      </View>
    );
  };

  const filteredRequests = requests.filter(
    (req) => !dismissedIds.includes(getRequestId(req)) && matchesFilter(req, selectedFilter)
  );

  return (
    <ScreenWrapper>
      <Header title="Incoming Requests" showBack fallbackRoute="Dashboard" />
      <View style={styles.filtersContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersContent}>
          {requestFilters.map((filter) => {
            const isSelected = selectedFilter === filter;
            return (
              <TouchableOpacity
                key={filter}
                style={[styles.filterTab, isSelected && styles.filterTabSelected]}
                onPress={() => setSelectedFilter(filter)}
                activeOpacity={0.75}
              >
                <Text style={[styles.filterText, isSelected && styles.filterTextSelected]}>{filter}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.stateSubtitle}>Loading requests...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContainer}>
          <Ionicons name="cloud-offline-outline" size={42} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Couldn't load requests</Text>
          <Text style={styles.stateSubtitle}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={fetchIncoming} activeOpacity={0.8}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : filteredRequests.length === 0 ? (
        <View style={styles.centerContainer}>
          <Ionicons name="file-tray-outline" size={42} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>
            No {selectedFilter === 'All' ? '' : selectedFilter.toLowerCase() + ' '}requests
          </Text>
          <Text style={styles.stateSubtitle}>Pull down to refresh for new driver requests.</Text>
        </View>
      ) : (
        <FlatList
          data={filteredRequests}
          keyExtractor={(item, index) => String(getRequestId(item) || index)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContainer}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        />
      )}
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  listContainer: { padding: spacing.md, paddingTop: spacing.sm },
  filtersContainer: {
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  filtersContent: { paddingHorizontal: spacing.md, alignItems: 'center' },
  filterTab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.round,
    marginRight: spacing.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterTabSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: {
    color: colors.textMuted,
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semibold,
  },
  filterTextSelected: { color: colors.white },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyTitle: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  stateSubtitle: {
    fontSize: typography.sizes.sm,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 20,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  serviceBadge: {
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
    maxWidth: '62%',
  },
  serviceText: {
    color: colors.primary,
    fontWeight: typography.weights.bold,
    fontSize: typography.sizes.xs,
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.round,
  },
  statusText: { fontSize: typography.sizes.xs, fontWeight: typography.weights.semibold },
  pendingBadge: { backgroundColor: 'rgba(245, 158, 11, 0.16)' },
  pendingStatusText: { color: colors.warning },
  acceptedBadge: { backgroundColor: 'rgba(59, 130, 246, 0.18)' },
  acceptedStatusText: { color: colors.secondary },
  completedBadge: { backgroundColor: 'rgba(16, 185, 129, 0.16)' },
  completedStatusText: { color: colors.success },
  neutralBadge: { backgroundColor: colors.background },
  neutralStatusText: { color: colors.textMuted },
  driverName: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: spacing.xs,
  },
  detailLabel: { fontSize: typography.sizes.xs, color: colors.textMuted, flex: 0.42 },
  detailValue: { fontSize: typography.sizes.xs, color: colors.text, flex: 0.58, textAlign: 'right' },
  notesText: {
    fontSize: typography.sizes.xs,
    color: colors.textMuted,
    marginTop: spacing.xs,
    backgroundColor: colors.background,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
  },
  actionRow: { flexDirection: 'row', marginTop: spacing.md },
  btn: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
  },
  acceptBtn: { backgroundColor: colors.primary, marginRight: spacing.xs },
  acceptBtnText: { color: colors.white, fontWeight: typography.weights.bold, fontSize: typography.sizes.sm },
  rejectBtn: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    marginLeft: spacing.xs,
  },
  rejectBtnText: { color: colors.text, fontWeight: typography.weights.bold, fontSize: typography.sizes.sm },
  detailsBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  detailsBtnText: {
    color: colors.secondary,
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.semibold,
    marginRight: spacing.xs,
  },
  retryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    marginTop: spacing.md,
  },
  retryBtnText: { color: colors.white, fontSize: typography.sizes.sm, fontWeight: typography.weights.bold },
});

function getStatusStyle(status) {
  if (status === 'PENDING') return styles.pendingBadge;
  if (status === 'ACCEPTED' || status === 'IN_PROGRESS') return styles.acceptedBadge;
  if (status === 'COMPLETED') return styles.completedBadge;
  return styles.neutralBadge;
}

function getStatusTextStyle(status) {
  if (status === 'PENDING') return styles.pendingStatusText;
  if (status === 'ACCEPTED' || status === 'IN_PROGRESS') return styles.acceptedStatusText;
  if (status === 'COMPLETED') return styles.completedStatusText;
  return styles.neutralStatusText;
}