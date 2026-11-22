import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  ScrollView,
  Share,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Contacts from 'expo-contacts/legacy';

import { AppText } from './AppText';
import { Avatar } from './Avatar';
import { PrimaryButton } from './PrimaryButton';
import { TextButton } from './TextButton';
import { GroupedList, ListRow } from './GroupedList';
import { Toast } from './Toast';
import { Haptics } from '@/lib/haptics';
import { normalizePhoneToE164, hashPhoneE164 } from '@/lib/phoneHash';
import {
  findFriendsByHashes,
  type DiscoveredFriend,
  type Group,
} from '@/lib/api';
import { track } from '@/lib/analytics';
import { useMyGroups } from '@/hooks/useGroups';
import { Colors, Spacing, Radii } from '@/theme';

export interface FindFriendsModalProps {
  visible: boolean;
  onClose: () => void;
}

export function FindFriendsModal({ visible, onClose }: FindFriendsModalProps) {
  const { data: groups = [] } = useMyGroups();

  const [step, setStep] = useState<'priming' | 'loading' | 'results'>('priming');
  const [matches, setMatches] = useState<DiscoveredFriend[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (groups.length > 0 && !selectedGroup) {
      setSelectedGroup(groups[0]);
    }
  }, [groups, selectedGroup]);

  useEffect(() => {
    if (visible) {
      setStep('priming');
      setMatches([]);
    }
  }, [visible]);

  const handleScanContacts = async () => {
    void Haptics.selectionAsync().catch(() => {});
    setStep('loading');

    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== 'granted') {
        setStep('priming');
        setToastMessage('Contacts permission is needed to check for friends.');
        return;
      }

      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers],
      });

      const e164Set = new Set<string>();
      for (const contact of data) {
        for (const numObj of contact.phoneNumbers ?? []) {
          const raw = numObj.number ?? numObj.digits ?? '';
          const e164 = normalizePhoneToE164(raw);
          if (e164) e164Set.add(e164);
        }
      }

      const e164List = Array.from(e164Set).slice(0, 200);
      if (e164List.length === 0) {
        setMatches([]);
        setStep('results');
        return;
      }

      const hashes = await Promise.all(e164List.map((n) => hashPhoneE164(n)));
      const found = await findFriendsByHashes(hashes);
      setMatches(found);
      setStep('results');
    } catch (err: unknown) {
      console.warn('[FindFriendsModal] Contact scan error:', err);
      setStep('priming');
      setToastMessage('Unable to read contacts right now');
    }
  };

  const handleInviteFriend = async (friend: DiscoveredFriend) => {
    void Haptics.selectionAsync().catch(() => {});
    const targetGroup = selectedGroup ?? groups[0];
    if (!targetGroup) {
      setToastMessage('Create a group first to invite friends.');
      return;
    }

    const shareText = `Join "${targetGroup.name}" on shft. Each day, one of us films their day. Code: ${targetGroup.invite_code} https://shft.app/j/${targetGroup.invite_code}`;

    try {
      await Share.share({
        message: `${friend.name}, ${shareText}`,
      });
      void track('invite_shared', { groupId: targetGroup.id });
    } catch {
      // Dismissed
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <TextButton label="Close" onPress={onClose} />
          <AppText variant="headline">Find friends</AppText>
          <View style={styles.topSpacer} />
        </View>

        {step === 'priming' && (
          <View style={styles.primingContainer}>
            <View style={styles.primingCard}>
              <AppText variant="title2" style={styles.primingTitle}>
                See who is already on shft
              </AppText>
              <AppText variant="body" color="secondary" style={styles.primingBody}>
                We hash phone numbers on your phone. Raw contacts are never uploaded.
              </AppText>
            </View>
            <PrimaryButton
              label="Continue"
              onPress={() => {
                void handleScanContacts();
              }}
            />
          </View>
        )}

        {step === 'loading' && (
          <View style={styles.centerContainer}>
            <ActivityIndicator color={Colors.textPrimary} />
            <AppText variant="subhead" color="secondary">
              Checking hashed numbers…
            </AppText>
          </View>
        )}

        {step === 'results' && (
          <ScrollView contentContainerStyle={styles.resultsContent}>
            {groups.length > 1 && (
              <GroupedList header="INVITE TO GROUP" style={styles.listMargin}>
                {groups.map((g, idx) => (
                  <ListRow
                    key={g.id}
                    title={g.name}
                    value={selectedGroup?.id === g.id ? 'Selected' : undefined}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setSelectedGroup(g);
                    }}
                    isLast={idx === groups.length - 1}
                  />
                ))}
              </GroupedList>
            )}

            {matches.length === 0 ? (
              <View style={styles.emptyBox}>
                <AppText variant="body" color="secondary" style={styles.emptyText}>
                  None of your contacts have turned on friend discovery yet.
                </AppText>
              </View>
            ) : (
              <GroupedList header="ON SHFT" style={styles.listMargin}>
                {matches.map((friend, idx) => (
                  <ListRow
                    key={friend.id}
                    left={
                      <Avatar
                        uri={friend.avatar_url ?? undefined}
                        name={friend.name}
                        size={36}
                      />
                    }
                    title={friend.name}
                    subtitle={
                      friend.username ? `@${friend.username}` : undefined
                    }
                    right={
                      <TextButton
                        label="Invite to group"
                        onPress={() => {
                          void handleInviteFriend(friend);
                        }}
                        style={styles.inviteActionBtn}
                      />
                    }
                    isLast={idx === matches.length - 1}
                  />
                ))}
              </GroupedList>
            )}
          </ScrollView>
        )}

        <Toast
          message={toastMessage ?? ''}
          visible={toastMessage !== null}
          onHide={() => setToastMessage(null)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.hairline,
  },
  topSpacer: {
    width: 48,
  },
  primingContainer: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xxxl,
    justifyContent: 'space-between',
  },
  primingCard: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.hairline,
    padding: Spacing.xl,
    gap: Spacing.m,
  },
  primingTitle: {
    letterSpacing: -0.4,
  },
  primingBody: {
    lineHeight: 22,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.m,
  },
  resultsContent: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.xl,
    gap: Spacing.xl,
  },
  listMargin: {
    marginHorizontal: 0,
  },
  emptyBox: {
    backgroundColor: Colors.surface1,
    borderRadius: Radii.card,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 22,
  },
  inviteActionBtn: {
    paddingHorizontal: 0,
    paddingVertical: 4,
  },
});

