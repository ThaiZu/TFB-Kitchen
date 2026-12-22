<?php
namespace App\Kitchen\app\Services\Material;
use App\Kitchen\app\Repositories\Material\DeliveryRepository;
use App\Kitchen\app\Repositories\Material\MaterialStocktakingRepository;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;

class DeliveryService
{
    public function __construct(private DeliveryRepository $repository, private MaterialStocktakingRepository $materials) {}
    public function screen(?int $order=null): array
    {
        $shop=$this->shop();
        $result=$shop>0 ? ($order===null ? $this->repository->recent($shop) : $this->repository->detail($shop,$order)) : [];
        $detail=$order!==null ? ($result['data'] ?? null) : null;
        if (is_array($detail) && is_array($detail['lines'] ?? null)) {
            $groups=$this->groups($shop,$detail['lines']);
            if (isset($detail['delivery'])) {
                // Preserve both the WDT pallet number (including very long IDs) and
                // the original position used for field IDs across categories.
                $byPallet=[];
                foreach ($groups as $group) {
                    foreach ($group['lines'] as $line) {
                        $byPallet[$line['pallet_id'] ?? 'loose'][$group['name']][]=$line;
                    }
                }
                foreach ($detail['delivery']['pallets'] as $i=>$pallet) {
                    $detail['delivery']['pallets'][$i]['categories']=$byPallet[$pallet['pallet_id']] ?? [];
                }
            } else {
                $detail['line_groups']=$groups;
            }
        }
        return [
            'available'=>($result['success'] ?? false)===true,
            'orders'=>$order===null ? ($result['data'] ?? []) : [],
            'order'=>$detail,
            'has_shift'=>ShiftSession::current($shop)!==null,
        ];
    }
    public function receive(int $order,array $input): array
    {
        $shop=$this->shop(); $shift=$shop>0 ? ShiftSession::current($shop) : null;
        if (!$shift) return ['success'=>false,'code'=>403,'reason'=>'KITCHEN_SHIFT_REQUIRED'];
        // Do not forward browser-supplied employee IDs, prices or material IDs.
        $payload=array_intersect_key($input,array_flip([
            'shipment_revision','delivered_on','confirm_exclude_unmapped_products',
            'action','pallet_id','note','confirm_missing',
        ]));
        $invalid=['success'=>false,'code'=>422,'reason'=>'INVALID_DELIVERY_LINES'];
        if (array_filter($payload,'is_array')) return $invalid;
        foreach (['quantities','damaged','claims','pallet_notes'] as $key) {
            if (!array_key_exists($key,$input)) continue;
            if (!is_array($input[$key]) || array_filter($input[$key],'is_array')) return $invalid;
            $payload[$key]=$input[$key];
        }
        if (array_key_exists('extras',$input)) {
            if (!is_array($input['extras']) || !array_is_list($input['extras'])) return $invalid;
            $payload['extras']=[];
            foreach ($input['extras'] as $extra) {
                if (!is_array($extra) || array_filter($extra,'is_array')) return $invalid;
                $payload['extras'][]=array_intersect_key($extra,array_flip(['pallet_id','name','quantity','claim']));
            }
        }
        $result=$this->repository->receive($shop,$order,$payload);
        if (!($result['success'] ?? false)) return [
            'success'=>false,'code'=>((int)($result['code'] ?? 0)>=400 && (int)$result['code']<=599) ? (int)$result['code'] : 502,
            'reason'=>$result['description'] ?? 'DELIVERY_UNAVAILABLE','errors'=>$result['errors'] ?? [],
        ];
        ShiftSession::touch($shift);
        return ['success'=>true,'data'=>$result['data'] ?? []];
    }
    /**
     * Groups delivery lines by material category. The delivery lines carry no
     * category, so the names are matched against the existing material stock
     * list (same name, or a material name that starts the line name). Lines
     * keep their API position, which the receipt response refers to.
     */
    private function groups(int $shop,array $lines): array
    {
        $categories=[];
        $materials=$shop>0 ? $this->materials->materials($shop) : [];
        foreach (is_array($materials['data'] ?? null) ? $materials['data'] : [] as $material) {
            if (!is_array($material)) continue;
            $name=self::normalise((string)($material['material_name'] ?? ''));
            $category=trim((string)($material['category_name'] ?? ''));
            if ($name!=='' && $category!=='') $categories[$name]=$category;
        }
        $groups=[];
        foreach (array_values($lines) as $index=>$line) {
            if (!is_array($line)) continue;
            $line['position']=$index;
            $groups[self::category((string)($line['name'] ?? ''),$categories)][]=$line;
        }
        if (array_keys($groups)===[''] || $groups===[]) return [['name'=>'','lines'=>$groups[''] ?? []]];
        uksort($groups,static fn($a,$b)=>(((string)$a==='')<=>((string)$b==='')) ?: strnatcasecmp((string)$a,(string)$b));
        $result=[];
        foreach ($groups as $name=>$items) $result[]=['name'=>(string)$name,'lines'=>$items];
        return $result;
    }
    private static function category(string $name,array $categories): string
    {
        $name=self::normalise($name);
        if ($name==='') return '';
        if (isset($categories[$name])) return $categories[$name];
        $best='';$length=0;
        foreach ($categories as $material=>$category) {
            $size=strlen((string)$material);
            if ($size>$length && str_starts_with($name,(string)$material) && preg_match('/^[^\p{L}\p{N}]/u',substr($name,$size))) {$best=$category;$length=$size;}
        }
        return $best;
    }
    private static function normalise(string $value): string { return trim(preg_replace('/\s+/u',' ',mb_strtolower($value)) ?? ''); }
    private function shop(): int { return (int)((GlobalRegistry::get('user') ?? [])['shop_id'] ?? 0); }
}
