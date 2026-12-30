import React, { useState, useEffect, useMemo } from 'react';
import { ResponsiveDialog } from '@/components/ResponsiveDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Plus, Search, Package, Minus, X } from 'lucide-react';
import { toast } from 'sonner';
import { ProjectRun } from '@/interfaces/ProjectRun';
import { shoppingRowId } from '@/utils/shoppingRollup';

interface MaterialItem {
  id: string;
  name: string;
  quantity: number;
  unit: string | null;
}

interface CustomMaterialItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
}

interface MaterialsSelectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectRun: ProjectRun | null;
  onConfirm: (selectedMaterials: MaterialItem[], customMaterials: CustomMaterialItem[]) => void;
}

export const MaterialsSelectionDialog: React.FC<MaterialsSelectionDialogProps> = ({
  open,
  onOpenChange,
  projectRun,
  onConfirm
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [customMaterials, setCustomMaterials] = useState<CustomMaterialItem[]>([]);
  const [newCustomName, setNewCustomName] = useState('');
  const [newCustomQuantity, setNewCustomQuantity] = useState('');
  const [newCustomUnit, setNewCustomUnit] = useState('');

  // One row per product, the same grouping Shopping uses. Quantities start at 0, so nothing is
  // chosen until the homeowner picks it. Loads once per open so a background save cannot clear entries.
  useEffect(() => {
    if (!projectRun || !open) return;
    const products = new Map<string, MaterialItem>();
    const unlinked = new Set<string>();

    projectRun.phases.forEach(phase => {
      phase.operations.forEach(operation => {
        operation.steps.forEach(step => {
          step.materials?.forEach(material => {
            if (!material.library_id) {
              unlinked.add(material.name);
              return;
            }
            const unit = material.unit ? material.unit : null;
            const id = shoppingRowId('material', material.library_id, unit);
            if (!products.has(id)) products.set(id, { id, name: material.name, quantity: 0, unit });
          });
        });
      });
    });

    if (unlinked.size > 0) {
      toast.error(`Not in the materials library, so not listed: ${Array.from(unlinked).join(', ')}`);
    }
    setMaterials(Array.from(products.values()).sort((a, b) => a.name.localeCompare(b.name)));
    setCustomMaterials([]);
    setSearchQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectRun?.id, open]);

  // Filter materials based on search
  const filteredMaterials = useMemo(() => {
    if (!searchQuery.trim()) return materials;
    const query = searchQuery.toLowerCase();
    return materials.filter(m => m.name.toLowerCase().includes(query));
  }, [materials, searchQuery]);

  const updateQuantity = (id: string, quantity: number) => {
    setMaterials(prev => prev.map(m => 
      m.id === id ? { ...m, quantity: Math.max(0, quantity) } : m
    ));
  };

  const addCustomMaterial = () => {
    if (!newCustomName.trim()) {
      toast.error('Please enter a material name');
      return;
    }

    const quantity = parseInt(newCustomQuantity) || 0;
    
    const newCustomMaterial: CustomMaterialItem = {
      id: `custom-${Date.now()}`,
      name: newCustomName.trim(),
      quantity,
      unit: newCustomUnit.trim() || 'ea'
    };

    setCustomMaterials(prev => [...prev, newCustomMaterial]);
    setNewCustomName('');
    setNewCustomQuantity('');
    setNewCustomUnit('');
      };

  const removeCustomMaterial = (id: string) => {
    setCustomMaterials(prev => prev.filter(m => m.id !== id));
  };

  const updateCustomQuantity = (id: string, quantity: number) => {
    setCustomMaterials(prev => prev.map(m => 
      m.id === id ? { ...m, quantity: Math.max(0, quantity) } : m
    ));
  };

  const handleConfirm = () => {
    // Filter materials with quantity > 0
    const selectedMaterials = materials.filter(m => m.quantity > 0);
    const selectedCustom = customMaterials.filter(m => m.quantity > 0);
    
    if (selectedMaterials.length === 0 && selectedCustom.length === 0) {
      toast.error('Please add at least one material with quantity greater than 0');
      return;
    }

    onConfirm(selectedMaterials, selectedCustom);
    onOpenChange(false);
  };

  const selectedCount = materials.filter(m => m.quantity > 0).length + customMaterials.filter(m => m.quantity > 0).length;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      size="large"
      title="Select Materials to Purchase"
      description="Choose which materials you need to purchase for your project"
      planningToolHeader
      planningToolOnCancel={() => onOpenChange(false)}
      planningToolOnSave={() => void handleConfirm()}
      planningToolSaveDisabled={selectedCount === 0}
    >
      <div className="max-h-[600px] min-w-0 overflow-y-auto">
        <div className="min-w-0 space-y-4 sm:pr-4">
          {/* Search */}
          <div className="relative pt-2 pl-2">
            <Search className="absolute left-5 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
            <Input
              placeholder="Search materials..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>

          {/* Materials List */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span>Project Materials</span>
                <Badge variant="secondary">{filteredMaterials.length} items</Badge>
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Set quantity to add materials to your shopping list (0 = not needed)
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {filteredMaterials.map(material => (
                  <div key={material.id} className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="break-words text-sm font-medium">{material.name}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => updateQuantity(material.id, material.quantity - 1)}
                        disabled={material.quantity <= 0}
                        aria-label={`Less ${material.name}`}
                        className="h-11 w-11 p-0 sm:h-7 sm:w-7"
                      >
                        <Minus className="w-3 h-3" />
                      </Button>
                      <Input
                        type="number"
                        value={material.quantity}
                        onChange={(e) => updateQuantity(material.id, parseInt(e.target.value) || 0)}
                        aria-label={`Quantity of ${material.name}`}
                        className="h-11 w-20 text-center text-sm sm:h-7 sm:w-16"
                        min="0"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => updateQuantity(material.id, material.quantity + 1)}
                        aria-label={`More ${material.name}`}
                        className="h-11 w-11 p-0 sm:h-7 sm:w-7"
                      >
                        <Plus className="w-3 h-3" />
                      </Button>
                      <span className="min-w-0 text-sm text-muted-foreground sm:w-12">{material.unit}</span>
                    </div>
                  </div>
                ))}
                {filteredMaterials.length === 0 && (
                  <p className="text-center text-muted-foreground py-8">
                    {searchQuery ? 'No materials match your search' : 'No materials found in project'}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Custom Materials */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Custom Materials</CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Add materials not in the project list
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Add Custom Material - Inline Form */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-2">
                <Input
                  placeholder="Material name"
                  value={newCustomName}
                  onChange={(e) => setNewCustomName(e.target.value)}
                  className="h-11 basis-full sm:h-8 sm:flex-1 sm:basis-auto"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomMaterial();
                    }
                  }}
                />
                <Input
                  type="number"
                  placeholder="Qty"
                  value={newCustomQuantity}
                  onChange={(e) => setNewCustomQuantity(e.target.value)}
                  className="h-11 w-20 text-center sm:h-8"
                  min="0"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomMaterial();
                    }
                  }}
                />
                <Input
                  placeholder="Unit"
                  value={newCustomUnit}
                  onChange={(e) => setNewCustomUnit(e.target.value)}
                  className="h-11 w-20 sm:h-8"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomMaterial();
                    }
                  }}
                />
                <Button 
                  onClick={addCustomMaterial} 
                  size="sm"
                  aria-label="Add custom material"
                  className="h-11 px-3 sm:h-8"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>

              {/* Custom Materials List */}
              {customMaterials.length > 0 && (
                <div className="space-y-2">
                  {customMaterials.map(material => (
                    <div key={material.id} className="flex flex-col gap-2 rounded-lg border p-2 sm:flex-row sm:items-center">
                      <div className="flex-1 min-w-0">
                        <p className="break-words text-sm font-medium">{material.name}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateCustomQuantity(material.id, material.quantity - 1)}
                          disabled={material.quantity <= 0}
                          aria-label={`Less ${material.name}`}
                          className="h-11 w-11 p-0 sm:h-7 sm:w-7"
                        >
                          <Minus className="w-3 h-3" />
                        </Button>
                        <Input
                          type="number"
                          value={material.quantity}
                          onChange={(e) => updateCustomQuantity(material.id, parseInt(e.target.value) || 0)}
                          aria-label={`Quantity of ${material.name}`}
                          className="h-11 w-20 text-center text-sm sm:h-7 sm:w-16"
                          min="0"
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateCustomQuantity(material.id, material.quantity + 1)}
                          aria-label={`More ${material.name}`}
                          className="h-11 w-11 p-0 sm:h-7 sm:w-7"
                        >
                          <Plus className="w-3 h-3" />
                        </Button>
                        <span className="text-sm text-muted-foreground w-12">{material.unit}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeCustomMaterial(material.id)}
                          aria-label={`Remove ${material.name}`}
                          className="h-11 w-11 p-0 sm:h-7 sm:w-7"
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {selectedCount > 0 ? (
        <p className="pt-2 text-sm text-muted-foreground">
          {selectedCount} item{selectedCount !== 1 ? 's' : ''} selected
        </p>
      ) : null}
    </ResponsiveDialog>
  );
};
