// FE-COMP-RELEASEVISUALS-001 to FE-COMP-RELEASEVISUALS-004
import { describe, expect, it } from 'vitest';
import { render } from '../../../tests/helpers/render';
import { ReleaseFeatureVisual } from './ReleaseNoticeVisuals';

describe('ReleaseFeatureVisual', () => {
  it('FE-COMP-RELEASEVISUALS-001: the places picture shows the library and the copy that folds into its original', () => {
    const { container, getAllByText } = render(<ReleaseFeatureVisual visual="places" iconName="MapPin" />);
    expect(container.querySelector('.rn-vis-places')).not.toBeNull();
    // Three places on the shelf plus the stray copy of the first one.
    expect(container.querySelectorAll('.rn-pl-card')).toHaveLength(4);
    expect(getAllByText('Kölner Dom')).toHaveLength(2);
    expect(container.querySelector('.rn-pl-merged')).toHaveTextContent('2');
  });

  it('FE-COMP-RELEASEVISUALS-002: the globe draws the land twice for its turn, two routes and a plane on each', () => {
    const { container, getByText } = render(<ReleaseFeatureVisual visual="globe" iconName="Globe" />);
    expect(container.querySelectorAll('.rn-gl-land')).toHaveLength(12);
    expect(container.querySelectorAll('.rn-gl-visited')).toHaveLength(6);
    expect(container.querySelectorAll('.rn-gl-route')).toHaveLength(2);
    expect(container.querySelectorAll('.rn-gl-plane')).toHaveLength(2);
    expect(getByText('41 200 km')).toBeInTheDocument();
  });

  it('FE-COMP-RELEASEVISUALS-003: the journey picture pairs a page and its readers with the share panel', () => {
    const { container, getByText } = render(<ReleaseFeatureVisual visual="journey" iconName="BookOpen" />);
    expect(container.querySelectorAll('.rn-jr-readers i')).toHaveLength(3);
    expect(container.querySelectorAll('.rn-jr-row')).toHaveLength(4);
    expect(getByText('trek/j/kyoto')).toBeInTheDocument();
    expect(container.querySelector('.rn-jr-count')).not.toBeNull();
  });

  it('FE-COMP-RELEASEVISUALS-004: a picture this client does not know falls back to the card icon', () => {
    const { container } = render(<ReleaseFeatureVisual visual="unknown" iconName="Globe" />);
    expect(container.querySelector('.rn-vis-icon svg')).not.toBeNull();
  });
});
