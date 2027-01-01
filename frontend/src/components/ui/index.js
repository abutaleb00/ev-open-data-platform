// Barrel for the portal's shared UI. Import from '@/components/ui' so a page
// never reaches into an individual file and the internal layout can change.

export {
    Button,
    Badge,
    StatusBadge,
    humanise,
    Card,
    CardHeader,
    CardBody,
    Panel,
    Spinner,
    LoadingBlock,
    SkeletonRows,
    EmptyState,
    Callout
} from './primitives';

export {
    Field,
    FieldAffordances,
    TextField,
    TextareaField,
    SelectField,
    ToggleField,
    ChipPicker,
    SearchInput,
    Segmented
} from './forms';

export { PageHeader, StatTile, StatGrid, Toolbar, Tabs, SplitLayout } from './layout';

export { DataTable, Pagination, TableFooter } from './DataTable';

export { Modal, ConfirmDialog } from './Modal';

export { ToastProvider, useToast, toastApiError } from './Toast';

export { CompliancePanel, ComplianceScore, ComplianceIssueList } from './Compliance';

export { OpeningHoursEditor } from './OpeningHours';

export { ImageManager } from './ImageManager';

export { default as CodeBlock } from './CodeBlock';
