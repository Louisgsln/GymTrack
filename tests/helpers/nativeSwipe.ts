// Expose responder callbacks and finish animations immediately in renderer tests.
export const PanResponder = {
  create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
};

export const Platform = { OS: 'ios' };

class Value {
  constructor(public value: number) {}
  setValue(value: number) {
    this.value = value;
  }
  stopAnimation() {}
  interpolate() {
    return this.value;
  }
}

export const Animated = {
  View: 'View',
  Value,
  timing: (value: Value, { toValue }: { toValue: number }) => ({
    start: () => value.setValue(toValue),
    stop: () => value.stopAnimation(),
  }),
};
