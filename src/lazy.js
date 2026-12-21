/**
 * Parts of the app that load on demand (their own chunk in build/). lazyPart() wraps
 * React.lazy and tries a failed download once more; <LazyPart> shows a small
 * placeholder while it loads and a "reload" note when it can't be fetched (offline
 * before the part was ever cached).
 */
import { __ } from '@wordpress/i18n';
import { lazy, Suspense, Component } from '@wordpress/element';

export const lazyPart = (load) => lazy(() => load().catch(() => new Promise((resolve) => setTimeout(resolve, 800)).then(load)));

class PartBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { failed: false };
    }

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        if (this.state.failed) {
            return (
                <div className="pn-unknown-block" role="alert">
                    <strong>{__('This part of the app could not be loaded.', 'professional-notebook')}</strong>
                    <span>{__('Check your connection, then reload the page.', 'professional-notebook')}</span>
                </div>
            );
        }
        return this.props.children;
    }
}

export const LazyPart = ({ children, fallback }) => (
    <PartBoundary>
        <Suspense fallback={fallback === undefined ? <div className="pn-skeleton" style={{ height: '64px' }} aria-busy="true" /> : fallback}>
            {children}
        </Suspense>
    </PartBoundary>
);

/** A component that is downloaded the first time it is shown. */
export const lazyComponent = (load, fallback) => {
    const Part = lazyPart(load);
    const Wrapped = (props) => <LazyPart fallback={fallback}><Part {...props} /></LazyPart>;
    return Wrapped;
};
