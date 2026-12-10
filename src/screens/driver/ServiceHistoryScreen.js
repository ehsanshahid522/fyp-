import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  ScrollView,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  StatusBar,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { Text } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/ScreenWrapper';
import { Header } from '../../components/Header';
import { API_URL } from '../../config/api.config';
import { useAuth } from '../../context/AuthContext';

const normalizeStatus = (rawStatus) => {
  const upper = (rawStatus || 'PENDING').toUpperCase();
  if (upper === 'COMPLETED') return 'completed';
  if (upper === 'CANCELLED') return 'cancelled';
  if (['IN_PROGRESS', 'ACCEPTED', 'PENDING'].includes(upper)) return 'in_progress';
  return 'in_progress';
};

const formatVehicle = (req) => {
  if (typeof req.vehicleDetails === 'string' && req.vehicleDetails.trim()) {
    return { name: req.vehicleDetails.trim(), plate: '' };
  }
  const v =
    (req.vehicleDetails && typeof req.vehicleDetails === 'object' && req.vehicleDetails) ||
    (req.vehicleInfo && typeof req.vehicleInfo === 'object' && req.vehicleInfo) ||
    null;
  if (v) {
    const name = [v.make, v.model, v.year].filter(Boolean).join(' ') || 'Vehicle';
    const plate = v.plateNumber || v.registrationNumber || '';
    return { name, plate };
  }
  return { name: 'Not specified', plate: '' };
};

const formatLocation = (loc) => {
  if (typeof loc === 'string' && loc.trim()) return loc.trim();
  if (loc?.address) return loc.address;
  if (loc?.latitude != null && loc?.longitude != null) {
    return `${Number(loc.latitude).toFixed(4)}, ${Number(loc.longitude).toFixed(4)}`;
  }
  return 'Location recorded';
};

const mapRequestToHistoryItem = (req) => {
  const created = req.createdAt ? new Date(req.createdAt) : null;
  const validDate = created && !Number.isNaN(created.getTime());
  const vehicle = formatVehicle(req);

  return {
    id: req.id || req._id || 'SR-UNKNOWN',
    issueType: req.serviceType || 'Roadside Assistance',
    date: validDate ? created.toLocaleDateString() : 'N/A',
    time: validDate
      ? created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '',
    location: formatLocation(req.location),
    vehicle: vehicle.name,
    vehicleNumber: vehicle.plate,
    mechanicName: req.mechanicName || req.mechanic?.fullName || 'Unassigned',
    mechanicRating: Number(req.rating || req.mechanicRating || 0),
    cost: req.cost != null && req.cost !== '' ? `PKR ${req.cost}` : 'Pending quote',
    status: normalizeStatus(req.status),
    rawStatus: (req.status || 'PENDING').toUpperCase(),
    notes: req.notes || req.description || 'No additional notes provided.',
  };
};

const ServiceHistoryScreen = ({ navigation }) => {
  const showBack = navigation.getState()?.type === 'stack';
  const { token } = useAuth();

  const [serviceHistory, setServiceHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCard, setExpandedCard] = useState(null);

  const fetchHistory = useCallback(async ({ isRefresh = false } = {}) => {
    if (!token) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const response = await fetch(`${API_URL}/requests/driver`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || 'Failed to load service history.');
      }
      const list = Array.isArray(data.requests) ? data.requests : [];
      setServiceHistory(list.map(mapRequestToHistoryItem));
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load service history. Check your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const filters = useMemo(() => {
    const completedCount = serviceHistory.filter((i) => i.status === 'completed').length;
    const inProgressCount = serviceHistory.filter((i) => i.status === 'in_progress').length;
    const cancelledCount = serviceHistory.filter((i) => i.status === 'cancelled').length;

    return [
      { label: 'All', value: 'all', count: serviceHistory.length },
      { label: 'Completed', value: 'completed', count: completedCount },
      { label: 'Active / Pending', value: 'in_progress', count: inProgressCount },
      { label: 'Cancelled', value: 'cancelled', count: cancelledCount },
    ];
  }, [serviceHistory]);

  const onRefresh = () => {
    fetchHistory({ isRefresh: true });
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed':
        return '#10B981';
      case 'in_progress':
        return '#FF7A00';
      case 'cancelled':
        return '#EF4444';
      default:
        return '#6B7280';
    }
  };

  const getStatusLabel = (item) => {
    if (item.rawStatus === 'PENDING') return 'Pending';
    if (item.rawStatus === 'ACCEPTED') return 'Accepted';
    switch (item.status) {
      case 'completed':
        return 'Completed';
      case 'in_progress':
        return 'In Progress';
      case 'cancelled':
        return 'Cancelled';
      default:
        return 'Unknown';
    }
  };

  const getIssueIcon = (issueType) => {
    const type = (issueType || '').toLowerCase();
    if (type.includes('tire') || type.includes('puncture')) return 'warning-outline';
    if (type.includes('battery')) return 'flash-outline';
    if (type.includes('fuel')) return 'water-outline';
    if (type.includes('engine') || type.includes('diag')) return 'hammer-outline';
    if (type.includes('tow')) return 'git-branch-outline';
    return 'car-outline';
  };

  const filteredHistory = serviceHistory.filter((item) => {
    const matchesFilter =
      selectedFilter === 'all' || item.status === selectedFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      item.id.toLowerCase().includes(q) ||
      item.issueType.toLowerCase().includes(q) ||
      item.mechanicName.toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  const renderServiceCard = ({ item }) => (
    <TouchableOpacity
      style={styles.serviceCard}
      onPress={() => setExpandedCard(expandedCard === item.id ? null : item.id)}
      activeOpacity={0.7}
    >
      {/* Card Header */}
      <View style={styles.cardHeader}>
        <View style={styles.issueContainer}>
          <View style={styles.iconBg}>
            <Ionicons
              name={getIssueIcon(item.issueType)}
              size={24}
              color="#0F4C81"
            />
          </View>
          <View style={styles.issueTextContainer}>
            <Text style={styles.issueType}>{item.issueType}</Text>
            <Text style={styles.serviceId}>{item.id}</Text>
          </View>
        </View>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: getStatusColor(item.status) },
          ]}
        >
          <Text style={styles.statusText}>{getStatusLabel(item)}</Text>
        </View>
      </View>

      {/* Quick Info Row */}
      <View style={styles.quickInfoRow}>
        <View style={styles.quickInfoItem}>
          <Ionicons name="calendar-outline" size={14} color="#666" />
          <Text style={styles.quickInfoText}>{item.date}</Text>
        </View>
        {!!item.time && (
          <>
            <View style={styles.quickInfoDivider} />
            <View style={styles.quickInfoItem}>
              <Ionicons name="time-outline" size={14} color="#666" />
              <Text style={styles.quickInfoText}>{item.time}</Text>
            </View>
          </>
        )}
        <View style={styles.quickInfoDivider} />
        <View style={styles.quickInfoItem}>
          <Ionicons name="cash-outline" size={14} color="#FF7A00" />
          <Text style={[styles.quickInfoText, { color: '#FF7A00', fontWeight: '700' }]}>
            {item.cost}
          </Text>
        </View>
      </View>

      {/* Expandable Details */}
      {expandedCard === item.id && (
        <View style={styles.expandedDetails}>
          <View style={styles.detailSection}>
            <View style={styles.detailHeader}>
              <Ionicons name="location-outline" size={18} color="#0F4C81" />
              <Text style={styles.detailSectionTitle}>Location</Text>
            </View>
            <Text style={styles.detailValue}>{item.location}</Text>
          </View>

          <View style={styles.detailSection}>
            <View style={styles.detailHeader}>
              <Ionicons name="car-outline" size={18} color="#0F4C81" />
              <Text style={styles.detailSectionTitle}>Vehicle</Text>
            </View>
            <Text style={styles.detailValue}>{item.vehicle}</Text>
            {!!item.vehicleNumber && (
              <Text style={styles.detailSubValue}>{item.vehicleNumber}</Text>
            )}
          </View>

          <View style={styles.detailSection}>
            <View style={styles.detailHeader}>
              <Ionicons name="person-outline" size={18} color="#0F4C81" />
              <Text style={styles.detailSectionTitle}>Mechanic</Text>
            </View>
            <View style={styles.mechanicContainer}>
              <View>
                <Text style={styles.detailValue}>{item.mechanicName}</Text>
                {item.mechanicRating > 0 && (
                  <View style={styles.ratingContainer}>
                    {[...Array(5)].map((_, i) => (
                      <Ionicons
                        key={i}
                        name={i < Math.floor(item.mechanicRating) ? 'star' : 'star-outline'}
                        size={12}
                        color="#FFB800"
                        style={{ marginRight: 2 }}
                      />
                    ))}
                    <Text style={styles.ratingValue}>{item.mechanicRating.toFixed(1)}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>

          <View style={styles.detailSection}>
            <View style={styles.detailHeader}>
              <Ionicons name="document-text-outline" size={18} color="#0F4C81" />
              <Text style={styles.detailSectionTitle}>Notes</Text>
            </View>
            <Text style={styles.notesText}>{item.notes}</Text>
          </View>

          <View style={styles.actionButtons}>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() =>
                navigation.navigate('HomeStack', {
                  screen: 'RequestDetails',
                  params: { requestId: item.id },
                })
              }
            >
              <Ionicons name="eye-outline" size={18} color="#0F4C81" />
              <Text style={styles.actionButtonText}>View Details</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionButton, styles.rebookButton]}
              onPress={() =>
                navigation.navigate('HomeStack', {
                  screen: 'CreateRequest',
                  params: { serviceType: item.issueType },
                })
              }
            >
              <Ionicons name="refresh-outline" size={18} color="#FF7A00" />
              <Text style={[styles.actionButtonText, { color: '#FF7A00' }]}>
                Rebook Service
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Expand Indicator */}
      <View style={styles.expandIndicator}>
        <Ionicons
          name={expandedCard === item.id ? 'chevron-up' : 'chevron-down'}
          size={20}
          color="#0F4C81"
        />
      </View>
    </TouchableOpacity>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyStateContainer}>
      <View style={styles.emptyIconBg}>
        <Ionicons name="car-outline" size={50} color="#CCC" />
      </View>
      <Text style={styles.emptyStateTitle}>No Service History</Text>
      <Text style={styles.emptyStateSubtitle}>
        {searchQuery
          ? 'No services match your search'
          : 'Your roadside assistance requests will appear here'}
      </Text>
    </View>
  );

  return (
    <ScreenWrapper>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <Header title="Service History" showBack={showBack} />

      <View style={styles.headerContent}>
        <View>
          <Text style={styles.headerTitle}>Service History</Text>
          <Text style={styles.headerSubtitle}>
            View all your previous roadside assistance requests
          </Text>
        </View>
      </View>

      {!!error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => fetchHistory()} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.searchFilterContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={20} color="#999" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by ID, type, or mechanic..."
            placeholderTextColor="#CCC"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {!!searchQuery && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-outline" size={20} color="#999" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterContainer}
        contentContainerStyle={styles.filterContent}
      >
        {filters.map((filter) => (
          <TouchableOpacity
            key={filter.value}
            style={[
              styles.filterButton,
              selectedFilter === filter.value && styles.filterButtonActive,
            ]}
            onPress={() => setSelectedFilter(filter.value)}
          >
            <Text
              style={[
                styles.filterButtonText,
                selectedFilter === filter.value && styles.filterButtonTextActive,
              ]}
            >
              {filter.label}
            </Text>
            <View
              style={[
                styles.countBadge,
                selectedFilter === filter.value && styles.countBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.countText,
                  selectedFilter === filter.value && styles.countTextActive,
                ]}
              >
                {filter.count}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color="#0F4C81" />
        </View>
      ) : (
        <FlatList
          data={filteredHistory}
          renderItem={renderServiceCard}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmptyState()}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        />
      )}
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  headerContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F4C81',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#666',
    fontWeight: '400',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 12,
    flex: 1,
    marginRight: 10,
  },
  retryBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  searchFilterContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#E0E0E0',
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 44,
    backgroundColor: '#F9FAFB',
  },
  searchInput: {
    flex: 1,
    marginHorizontal: 10,
    fontSize: 14,
    color: '#333',
  },
  filterContainer: {
    backgroundColor: '#F9FAFB',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    maxHeight: 58,
  },
  filterContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  filterButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#E5E7EB',
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterButtonActive: {
    backgroundColor: '#0F4C81',
    borderColor: '#0F4C81',
  },
  filterButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  filterButtonTextActive: {
    color: '#FFFFFF',
  },
  countBadge: {
    backgroundColor: '#CCC',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  countBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#555',
  },
  countTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingBottom: 24,
  },
  serviceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  issueContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconBg: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F0F4F8',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  issueTextContainer: {
    flex: 1,
  },
  issueType: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F4C81',
    marginBottom: 2,
  },
  serviceId: {
    fontSize: 12,
    color: '#999',
    fontWeight: '500',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginLeft: 12,
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  quickInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#F9FAFB',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  quickInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  quickInfoText: {
    fontSize: 12,
    color: '#666',
    fontWeight: '500',
  },
  quickInfoDivider: {
    width: 1,
    height: 16,
    backgroundColor: '#E0E0E0',
    marginHorizontal: 8,
  },
  expandedDetails: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    gap: 14,
  },
  detailSection: {
    gap: 6,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  detailSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F4C81',
  },
  detailValue: {
    fontSize: 13,
    color: '#333',
    fontWeight: '600',
  },
  detailSubValue: {
    fontSize: 12,
    color: '#999',
    fontWeight: '500',
    marginTop: 2,
  },
  mechanicContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 3,
  },
  ratingValue: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333',
    marginLeft: 4,
  },
  notesText: {
    fontSize: 13,
    color: '#666',
    fontWeight: '400',
    lineHeight: 18,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F0F4F8',
    gap: 6,
    borderWidth: 1,
    borderColor: '#E0E8F0',
  },
  rebookButton: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FFE0CC',
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F4C81',
  },
  expandIndicator: {
    alignItems: 'center',
    paddingVertical: 8,
    backgroundColor: '#F9FAFB',
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
  },
  emptyStateContainer: {
    alignItems: 'center',
    paddingVertical: 80,
    backgroundColor: '#FFFFFF',
  },
  emptyIconBg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F0F4F8',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 6,
  },
  emptyStateSubtitle: {
    fontSize: 13,
    color: '#999',
    fontWeight: '400',
  },
});

export default ServiceHistoryScreen;