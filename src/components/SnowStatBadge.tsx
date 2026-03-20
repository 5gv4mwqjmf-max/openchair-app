import { View, Text, StyleSheet } from 'react-native';

export type StatType = 'sport' | 'stance' | 'vibe' | 'level' | 'lookingFor';

const LABELS: Record<StatType, Record<string, string>> = {
  sport:       { ski: 'Ski', snowboard: 'Snowboard', both: 'Both' },
  stance:      { regular: 'Regular', goofy: 'Goofy', 'n/a': 'N/A' },
  vibe: {
    apres: 'Après-ski', backcountry: 'Backcountry', parkrat: 'Park rat',
    cruiser: 'Casual cruiser', sendit: 'Send it', chill: 'Chill vibes',
  },
  level: {
    green: '● Green', blue: '■ Blue',
    black: '◆ Black', doubleblack: '◆◆ Double Black',
  },
  lookingFor:  { date: 'Date', skibuddy: 'Ski buddy', both: 'Both' },
};

function getBadgeStyle(type: StatType, value: string): { bg: string; text: string } {
  switch (type) {
    case 'sport':      return { bg: '#D4EAF7', text: '#2B6A8E' };
    case 'stance':     return { bg: '#E8E2F7', text: '#5E4C9E' };
    case 'vibe':       return { bg: '#FAE0DA', text: '#A0503C' };
    case 'level': {
      const map: Record<string, { bg: string; text: string }> = {
        green:       { bg: '#E8F5E9', text: '#2E7D32' },
        blue:        { bg: '#E3F2FD', text: '#1565C0' },
        black:       { bg: '#EBEBEB', text: '#2D3436' },
        doubleblack: { bg: '#E0E0E0', text: '#2D3436' },
      };
      return map[value] ?? { bg: '#EBEBEB', text: '#2D3436' };
    }
    case 'lookingFor': {
      const map: Record<string, { bg: string; text: string }> = {
        date:     { bg: '#FCE4EC', text: '#880E4F' },
        skibuddy: { bg: '#E0F2F1', text: '#00695C' },
        both:     { bg: '#D4EAF7', text: '#2B6A8E' },
      };
      return map[value] ?? { bg: '#EEE', text: '#444' };
    }
  }
}

interface SnowStatBadgeProps {
  type: StatType;
  value: string;
}

export function SnowStatBadge({ type, value }: SnowStatBadgeProps) {
  const label = LABELS[type]?.[value] ?? value;
  const { bg, text } = getBadgeStyle(type, value);

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color: text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  text: {
    fontSize: 13,
    fontWeight: '500',
  },
});
