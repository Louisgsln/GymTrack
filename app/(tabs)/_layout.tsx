import { Tabs } from 'expo-router';
import { useServices } from '../../src/providers/AppProvider';
import { useWindowDimensions, View } from 'react-native';
import { Icon } from '../../src/components/Icon';
import { useTheme } from '../../src/theme/useTheme';
import { useTranslation } from '../../src/i18n/useTranslation';
import { fontFace } from '../../src/theme/typography';
const tabs = [
  ['index', 'today', 'house'],
  ['diary', 'diaryNav', 'book-open'],
  ['train', 'train', 'dumbbell'],
  ['progress', 'progressNav', 'chart-no-axes-column-increasing'],
  ['profile', 'profileModeSettings', 'circle-user-round'],
] as const;
export default function TabNavigation() {
  const c = useTheme(),
    t = useTranslation();
  const { authSync } = useServices();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.max(1, fontScale) <= 360;
  return (
    <>
      <Tabs
        key={authSync.ownerId}
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: c.accent,
          tabBarInactiveTintColor: c.muted,
          tabBarLabelStyle: { fontFamily: fontFace(600), fontSize: 11 },
          tabBarStyle: {
            backgroundColor: c.navigation,
            borderTopColor: c.border,
            elevation: 0,
            shadowOpacity: 0,
          },
          sceneStyle: { backgroundColor: c.background },
        }}
      >
        {tabs.map(([name, key, icon]) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: t(key),
              tabBarLabel:
                compact && name === 'index' ? t('homeShort') : t(key),
              tabBarAccessibilityLabel: t(key),
              tabBarButtonTestID: 'tab-' + name,
              tabBarIcon: ({ focused }) => (
                <View
                  style={{
                    width: 42,
                    height: 27,
                    borderRadius: 14,
                    justifyContent: 'center',
                    alignItems: 'center',
                    backgroundColor: focused ? c.soft : 'transparent',
                  }}
                >
                  <Icon
                    name={icon}
                    color={focused ? c.accent : c.muted}
                    size={21}
                  />
                </View>
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
}
